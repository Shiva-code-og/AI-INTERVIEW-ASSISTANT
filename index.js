"use strict";

const byId = id => document.getElementById(id);
const { total, murf, assembly } = document.body.dataset;
const recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const canRecord = assembly === "1"
    ? Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
    : Boolean(recognition);
const input = byId("answer");
const record = byId("record");
const submit = byId("submit");
const soundBtn = byId("soundBtn");
const replay = byId("replay");
const guide = byId("guide");
let soundOn = true;
let turn = null;
let subject = "";
let busy = false;
let capture = null;
let playback = null;

function setButton(button, label, icon) {
    button.querySelector("span").textContent = label;
    if (icon) button.querySelector("use").setAttribute("href", "#" + icon);
}

function show(id) {
    for (const name of ["setup", "interview", "review"]) byId(name).hidden = name !== id;
    window.scrollTo(0, 0);
    byId(id).querySelector('[tabindex="-1"]').focus({ preventScroll: true });
}

async function post(path, body, timeout = 32000) {
    const upload = body instanceof FormData;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(path, {
            method: "POST",
            headers: upload ? { "X-Interview": "audio" } : { "Content-Type": "application/json" },
            body: upload ? body : JSON.stringify(body),
            signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Please try again.");
        return data;
    } catch (error) {
        if (error.name === "AbortError") throw new Error("Request timed out. Please try again.");
        if (error instanceof TypeError || error instanceof SyntaxError) {
            throw new Error("Couldn’t reach the interview server. Please try again.");
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

function controls() {
    input.readOnly = busy || Boolean(capture);
    submit.disabled = input.readOnly || !input.value.trim() || input.value.length > input.maxLength;
    byId("end").disabled = input.readOnly;
    record.disabled = busy || Boolean(capture && !capture.stop);
    replay.disabled = input.readOnly;
}

function stopSpeech() {
    if (!playback) return;
    const old = playback;
    playback = null;
    clearTimeout(old.timer);
    old.controller.abort();
    old.audio?.pause();
    if (old.url) URL.revokeObjectURL(old.url);
    if (old.utterance) window.speechSynthesis.cancel();
    setButton(replay, "Replay", "sound");
}

// Reading the question is optional. Playback never blocks an answer.
async function speak() {
    stopSpeech();
    const task = { controller: new AbortController() };
    playback = task;
    const done = () => { if (playback === task) stopSpeech(); };
    setButton(replay, "Stop", "stop");
    task.timer = setTimeout(done, 60000);
    if (murf === "1") {
        const timer = setTimeout(() => task.controller.abort(), 12000);
        try {
            const response = await fetch("/speech", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ session: turn.session }),
                signal: task.controller.signal,
            });
            if (!response.ok) throw new Error();
            const audio = await response.blob();
            if (task !== playback) return;
            task.url = URL.createObjectURL(audio);
            task.audio = new Audio(task.url);
            task.audio.onended = done;
            await task.audio.play();
            task.audio.onerror = done;
            return;
        } catch {
            if (task !== playback) return;
        } finally {
            clearTimeout(timer);
        }
    }
    if (!window.speechSynthesis) return done();
    task.utterance = new SpeechSynthesisUtterance(turn.question);
    task.utterance.lang = "en-US";
    task.utterance.onend = done;
    task.utterance.onerror = done;
    window.speechSynthesis.speak(task.utterance);
}

function renderQuestion() {
    input.value = "";
    byId("status").textContent = "";
    byId("subject").textContent = subject;
    byId("count").textContent = `Question ${turn.number} of ${total}`;
    byId("question").textContent = turn.question;
    byId("sessionMode").textContent = turn.notice || (turn.live
        ? "Adaptive AI interview" : "Guided practice · Self-review after your last answer");
    document.querySelectorAll("#progress i").forEach((item, i) => {
        item.classList.toggle("filled", i < turn.number);
    });
    setButton(submit, turn.number === Number(total) ? "Finish & review" : "Submit answer");
    show("interview");
    if (soundOn) speak();
}

async function startInterview() {
    const start = byId("start");
    start.disabled = true;
    byId("startError").textContent = "";
    setButton(start, "Starting…");
    subject = document.querySelector("input[name=topic]:checked").value;
    try {
        turn = await post("/start-interview", { subject });
        renderQuestion();
        controls();
    } catch (error) {
        byId("startError").textContent = error.message;
    } finally {
        start.disabled = false;
        setButton(start, "Start interview");
    }
}

async function submitAnswer() {
    stopSpeech();
    busy = true;
    controls();
    setButton(submit, "Submitting…");
    byId("status").textContent = "Submitting your answer…";
    try {
        turn = await post("/submit-answer", { session: turn.session, answer: input.value.trim() });
        if (turn.complete) await review();
        else renderQuestion();
    } catch (error) {
        byId("status").textContent = error.message;
        setButton(submit, turn.number === Number(total) ? "Finish & review" : "Submit answer");
    } finally {
        busy = false;
        controls();
    }
}

function endCapture(task, message) {
    if (task !== capture) return;
    capture = null;
    clearTimeout(task.timer);
    task.stream?.getTracks().forEach(track => track.stop());
    record.classList.remove("recording");
    setButton(record, "Record answer", "mic");
    byId("status").textContent = message || "";
    controls();
}

function applyTranscript(task, text) {
    const value = [task.original, text].filter(Boolean).join(" ");
    input.value = value;
    return value.length > input.maxLength
        ? `Shorten your answer to ${input.maxLength} characters before submitting.`
        : "Check your transcript before submitting.";
}

function dictate(task) {
    const dictation = new recognition();
    dictation.lang = "en-US";
    dictation.continuous = true;
    dictation.interimResults = true;
    dictation.onresult = event => {
        if (task !== capture) return;
        const text = Array.from(event.results, item => item[0].transcript.trim()).join(" ");
        task.message = applyTranscript(task, text);
    };
    dictation.onerror = event => {
        const message = event.error === "not-allowed"
            ? "Microphone access denied. Allow access or type your answer."
            : "Dictation unavailable. Try again or type your answer.";
        endCapture(task, message);
    };
    dictation.onend = () => endCapture(task, task.message || "No speech detected. Try again or type.");
    task.stop = () => dictation.stop();
    task.cancel = () => dictation.abort();
    dictation.start();
}

async function recordAudio(task) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (task !== capture) {
        stream.getTracks().forEach(track => track.stop());
        return;
    }
    task.stream = stream;
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => endCapture(task, "Recording failed. Try again or type your answer.");
    recorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        if (task !== capture) return;
        clearTimeout(task.timer);
        task.stop = null;
        controls();
        if (!chunks.length) return endCapture(task, "No audio captured. Try again or type.");
        const data = new FormData();
        data.append("audio", new Blob(chunks, { type: recorder.mimeType }), "recording");
        byId("status").textContent = "Transcribing your answer…";
        try {
            const result = await post("/transcribe", data, 95000);
            if (task === capture) endCapture(task, applyTranscript(task, result.text));
        } catch (error) {
            endCapture(task, error.message);
        }
    };
    task.stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
    task.cancel = task.stop;
    recorder.start();
}

function stopRecording() {
    if (!capture?.stop) return;
    const task = capture;
    clearTimeout(task.timer);
    task.stop();
    task.stop = null;
    task.timer = setTimeout(() => {
        if (task !== capture) return;
        task.cancel?.();
        endCapture(task, "Recording timed out. Try again or type your answer.");
    }, 8000);
    setButton(record, "Finishing…");
    controls();
}

async function toggleRecording() {
    if (capture) return stopRecording();
    stopSpeech();
    const task = { original: input.value.trim() };
    capture = task;
    task.timer = setTimeout(() => endCapture(task, "Microphone request timed out. Try again or type."), 15000);
    controls();
    byId("status").textContent = "Waiting for microphone access…";
    try {
        if (assembly === "1") await recordAudio(task);
        else dictate(task);
        if (task !== capture) return;
        clearTimeout(task.timer);
        controls();
        record.classList.add("recording");
        setButton(record, "Stop recording", "stop");
        byId("status").textContent = "Listening… Recording stops after two minutes.";
        task.timer = setTimeout(stopRecording, 120000);
    } catch {
        endCapture(task, "Couldn’t open the microphone. Check permissions or type your answer.");
    }
}

function responseCard(item, index) {
    const card = document.createElement("details");
    card.open = index === 0;
    const title = document.createElement("summary");
    title.textContent = `${index + 1}. ${item.question}`;
    const answer = document.createElement("p");
    answer.textContent = item.answer;
    card.append(title, answer);
    if (item.cue) {
        const tip = document.createElement("p");
        tip.className = "cue";
        tip.textContent = "Review tip · " + item.cue;
        card.append(tip);
    }
    return card;
}

async function review() {
    stopSpeech();
    byId("retry").hidden = true;
    byId("restart").disabled = true;
    byId("stats").textContent = subject;
    byId("report").hidden = true;
    byId("responses").replaceChildren();
    const status = byId("reviewStatus");
    status.textContent = "Preparing your review…";
    show("review");
    try {
        const data = await post("/get-feedback", { session: turn.session });
        const report = data.feedback;
        status.textContent = data.retry ? "AI feedback unavailable. You can still review your answers below." : "";
        byId("retry").hidden = !data.retry;
        byId("stats").textContent = `${subject} · ${data.answers.length} of ${total} answered · ${report ? "AI review" : "Self-review"}`;
        if (report) {
            byId("report").hidden = false;
            byId("score").textContent = report.candidate_score + " / 5";
            byId("feedback").textContent = report.feedback;
            byId("improve").textContent = report.areas_of_improvement;
        }
        byId("responses").replaceChildren(...data.answers.map(responseCard));
    } catch (error) {
        status.textContent = error.message;
        byId("retry").hidden = false;
    } finally {
        byId("restart").disabled = false;
    }
}

function reset() {
    stopSpeech();
    turn = null;
    input.value = "";
    byId("responses").replaceChildren();
    byId("feedback").textContent = byId("improve").textContent = "";
    show("setup");
}

document.querySelector(".topics").onchange = event => {
    byId("selected").textContent = event.target.value;
};
byId("helpBtn").onclick = () => guide.showModal();
guide.querySelectorAll("button").forEach(button => { button.onclick = () => guide.close(); });
soundBtn.onclick = () => {
    soundOn = !soundOn;
    soundBtn.setAttribute("aria-pressed", String(soundOn));
    setButton(soundBtn, soundOn ? "Sound on" : "Sound off", soundOn ? "sound" : "mute");
    if (!soundOn) stopSpeech();
    else if (!byId("interview").hidden && !busy && !capture) speak();
};
replay.onclick = () => playback ? stopSpeech() : speak();
byId("start").onclick = startInterview;
byId("end").onclick = () => {
    const first = turn.number === 1;
    if (confirm(first ? "Leave this interview and choose a topic?" : "Finish and review only your submitted answers?")) {
        if (first) reset();
        else review();
    }
};
input.oninput = () => {
    byId("status").textContent = input.value.length > input.maxLength ? "Shorten your answer before submitting." : "";
    controls();
};
record.onclick = toggleRecording;
submit.onclick = submitAnswer;
byId("retry").onclick = review;
byId("restart").onclick = reset;
if (!canRecord) {
    record.hidden = true;
    byId("format").textContent = "Text";
    input.placeholder = "Type your answer here…";
}
if (!window.speechSynthesis && murf !== "1") {
    soundOn = false;
    soundBtn.hidden = replay.hidden = true;
}
window.addEventListener("pagehide", () => {
    stopSpeech();
    if (capture) {
        capture.cancel?.();
        endCapture(capture);
    }
});
