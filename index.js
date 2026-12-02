

// Global State
let mediaRecorder = null;
let recordingChunks = [];
let recordedBlob = null;
let currentSubject = null;
let isSpeaking = false;
let currentAudio = null;

// DOM Elements
const welcomeState = document.getElementById("welcomeState");
const interviewState = document.getElementById("interviewState");
const subjectBtns = document.querySelectorAll(".subject-btn");
const subjectBadge = document.getElementById("subjectBadge");
const subjectIcon = document.getElementById("subjectIcon");
const questionNum = document.getElementById("questionNum");
const speakingBubble = document.getElementById("speakingBubble");
const startInterviewBtn = document.getElementById("startInterviewBtn");
const recordBtn = document.getElementById("recordBtn");
const micIcon = document.getElementById("micIcon");
const stopIcon = document.getElementById("stopIcon");
const recordingStatus = document.getElementById("recordingStatus");
const submitBtn = document.getElementById("submitBtn");
const endInterviewBtn = document.getElementById("endInterviewBtn");
const feedbackSection = document.getElementById("feedbackSection");
const getFeedbackArea = document.getElementById("getFeedbackArea");
const getFeedbackBtn = document.getElementById("getFeedbackBtn");
const feedbackContent = document.getElementById("feedbackContent");
const feedbackSubject = document.getElementById("feedbackSubject");
const scoreCircle = document.getElementById("scoreCircle");
const scoreValue = document.getElementById("scoreValue");
const feedbackText = document.getElementById("feedbackText");
const improvementText = document.getElementById("improvementText");
const newInterviewBtn = document.getElementById("newInterviewBtn");

// Subject Icons Map
const iconMap = {
    "Self Introduction": "fas fa-user text-blue-400",
    "Generative AI": "fas fa-brain text-purple-400",
    "Python": "fab fa-python text-yellow-400",
    "English": "fas fa-language text-green-400",
    "HTML": "fab fa-html5 text-orange-400",
    "CSS": "fab fa-css3-alt text-blue-400"
};


// ========== UI STATE FUNCTIONS ==========

function showInterviewPanel(subject) {
    currentSubject = subject;
    
    subjectBtns.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.subject === subject);
    });
    
    welcomeState.classList.add("hidden");
    interviewState.classList.remove("hidden");
    feedbackSection.classList.add("hidden");
    
    subjectBadge.textContent = subject;
    subjectIcon.className = iconMap[subject] + " text-2xl";
    questionNum.textContent = "1";
    
    speakingBubble.classList.add("hidden");
    startInterviewBtn.classList.remove("hidden");
    recordBtn.classList.add("hidden");
    recordBtn.disabled = true;
    submitBtn.disabled = true;
    endInterviewBtn.disabled = true;
    recordingStatus.textContent = "Click Start Interview to begin";
}

function updateQuestionNumber(number) {
    questionNum.textContent = number;
}

function showSpeakingBubble() {
    speakingBubble.classList.remove("hidden");
}

function hideSpeakingBubble() {
    speakingBubble.classList.add("hidden");
}

function enableRecording() {
    recordBtn.disabled = false;
    endInterviewBtn.disabled = false;
    recordingStatus.textContent = "Click to record";
}

function disableRecording() {
    recordBtn.disabled = true;
    submitBtn.disabled = true;
    submitBtn.classList.add("hidden");
}

function showFeedbackSection() {
    feedbackSection.classList.remove("hidden");
    getFeedbackArea.classList.remove("hidden");
    feedbackContent.classList.add("hidden");
    endInterviewBtn.disabled = true;
    disableRecording();
    recordingStatus.textContent = "Interview ended";
    hideSpeakingBubble();
}

function displayFeedback(data) {
    feedbackSubject.textContent = data.subject || currentSubject;
    scoreValue.textContent = data.candidate_score || 0;
    
    const offset = 301.6 - ((data.candidate_score || 0) / 5) * 301.6;
    scoreCircle.style.strokeDashoffset = offset;
    
    feedbackText.textContent = data.feedback || "No feedback available";
    improvementText.textContent = data.areas_of_improvement || "No suggestions available";
    
    getFeedbackArea.classList.add("hidden");
    feedbackContent.classList.remove("hidden");
}

function resetToWelcome() {
    currentSubject = null;
    isSpeaking = false;
    mediaRecorder = null;
    recordingChunks = [];
    recordedBlob = null;
    
    if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
    }
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
    
    subjectBtns.forEach((btn) => {
        btn.classList.remove("active");
    });
    
    welcomeState.classList.remove("hidden");
    interviewState.classList.add("hidden");
    
    recordBtn.classList.remove("bg-red-500", "text-white", "recording-active");
    recordBtn.classList.add("bg-zinc-800/80", "text-gray-400");
    micIcon.classList.remove("hidden");
    stopIcon.classList.add("hidden");
    submitBtn.classList.add("hidden");
    
    speakingBubble.classList.add("hidden");
    
    scoreCircle.style.strokeDashoffset = 301.6;
    getFeedbackBtn.textContent = "Get Feedback";
    getFeedbackBtn.disabled = false;
}


// ========== AUDIO FUNCTIONS ==========

function speakWithBrowserTTS(text, onDone) {
    if (!("speechSynthesis" in window)) {
        console.warn("Browser speechSynthesis not supported.");
        hideSpeakingBubble();
        enableRecording();
        if (onDone) onDone();
        return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
        voices.find((v) => v.lang.startsWith("en") && /natalie|samantha|victoria|aria|jenny|zira|google us english/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en"));
    if (preferredVoice) {
        utterance.voice = preferredVoice;
    }

    speakingBubble.classList.remove("hidden");
    isSpeaking = true;
    recordBtn.disabled = true;
    recordingStatus.textContent = "Listening...";

    utterance.onend = () => {
        isSpeaking = false;
        speakingBubble.classList.add("hidden");
        enableRecording();
        if (onDone) onDone();
    };
    utterance.onerror = (e) => {
        console.error("Browser TTS error:", e);
        isSpeaking = false;
        speakingBubble.classList.add("hidden");
        enableRecording();
        if (onDone) onDone();
    };

    window.speechSynthesis.speak(utterance);
}

function decodeBase64Line(line) {
    const binaryString = atob(line.trim());
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}

function handleAudioStream(response, onComplete) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const supportsMSE =
        typeof MediaSource !== "undefined" &&
        MediaSource.isTypeSupported("audio/mpeg");

    let lineBuffer = "";
    let isStreamDone = false;
    let hasStartedPlayback = false;
    let audioUrl = null;

    // Show speaking bubble while streaming/playing audio
    speakingBubble.classList.remove("hidden");
    isSpeaking = true;
    recordBtn.disabled = true;
    recordingStatus.textContent = "Listening...";

    if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
    }
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    const audioEl = new Audio();
    currentAudio = audioEl;

    function cleanupPlayback(enableMic = true) {
        isSpeaking = false;
        speakingBubble.classList.add("hidden");
        if (enableMic) {
            enableRecording();
        }
        if (audioUrl) {
            URL.revokeObjectURL(audioUrl);
            audioUrl = null;
        }
    }

    audioEl.onended = () => cleanupPlayback(true);
    audioEl.onerror = (e) => {
        console.error("Audio playback error:", e, audioEl.error);
        cleanupPlayback(true);
    };

    function tryPlay() {
        if (hasStartedPlayback) return;
        hasStartedPlayback = true;
        audioEl.play().catch((err) => {
            hasStartedPlayback = false;
            console.warn("Audio play() blocked or failed:", err);
        });
    }

    if (supportsMSE) {
        const mediaSource = new MediaSource();
        audioUrl = URL.createObjectURL(mediaSource);
        audioEl.src = audioUrl;

        let sourceBuffer = null;
        const queue = [];
        let isSourceBufferReady = false;

        function maybeEndStream() {
            if (
                isStreamDone &&
                queue.length === 0 &&
                sourceBuffer &&
                !sourceBuffer.updating &&
                mediaSource.readyState === "open"
            ) {
                try {
                    mediaSource.endOfStream();
                } catch (e) {
                    console.warn("endOfStream error:", e);
                }
            }
        }

        function appendNext() {
            if (!isSourceBufferReady || !sourceBuffer || sourceBuffer.updating) {
                return;
            }
            if (queue.length > 0) {
                try {
                    sourceBuffer.appendBuffer(queue.shift());
                    tryPlay();
                } catch (e) {
                    console.error("SourceBuffer append error:", e);
                }
            } else {
                maybeEndStream();
            }
        }

        mediaSource.addEventListener("sourceopen", () => {
            try {
                sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
            } catch (e) {
                console.error("addSourceBuffer failed:", e);
                cleanupPlayback(true);
                return;
            }
            isSourceBufferReady = true;
            sourceBuffer.addEventListener("updateend", appendNext);
            appendNext();
        });

        function processChunk({ done, value }) {
            if (done) {
                if (lineBuffer.trim()) {
                    try {
                        queue.push(decodeBase64Line(lineBuffer));
                    } catch (e) {
                        console.error("Final base64 decode error:", e);
                    }
                    lineBuffer = "";
                }
                isStreamDone = true;
                appendNext();
                if (onComplete) onComplete();
                return;
            }

            lineBuffer += decoder.decode(value, { stream: true });
            const lines = lineBuffer.split("\n");
            lineBuffer = lines.pop() ?? "";

            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    queue.push(decodeBase64Line(line));
                } catch (e) {
                    console.error("Base64 decode error:", e);
                }
            }

            appendNext();
            reader.read().then(processChunk);
        }

        reader.read().then(processChunk);
    } else {
        // Fallback for browsers without audio/mpeg MediaSource support (e.g., Safari/iOS)
        const audioChunks = [];

        function processFallbackChunk({ done, value }) {
            if (done) {
                if (lineBuffer.trim()) {
                    try {
                        audioChunks.push(decodeBase64Line(lineBuffer));
                    } catch (e) {
                        console.error("Final base64 decode error:", e);
                    }
                    lineBuffer = "";
                }
                if (audioChunks.length === 0) {
                    console.error("No audio chunks received from server.");
                    cleanupPlayback(true);
                    if (onComplete) onComplete();
                    return;
                }
                const blob = new Blob(audioChunks, { type: "audio/mpeg" });
                audioUrl = URL.createObjectURL(blob);
                audioEl.src = audioUrl;
                tryPlay();
                if (onComplete) onComplete();
                return;
            }

            lineBuffer += decoder.decode(value, { stream: true });
            const lines = lineBuffer.split("\n");
            lineBuffer = lines.pop() ?? "";

            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    audioChunks.push(decodeBase64Line(line));
                } catch (e) {
                    console.error("Base64 decode error:", e);
                }
            }

            reader.read().then(processFallbackChunk);
        }

        reader.read().then(processFallbackChunk);
    }
}


// ========== RECORDING FUNCTIONS ==========

function startRecording() {
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
        const options = { mimeType: "audio/webm;codecs=opus" };
        
        if (!MediaRecorder.isTypeSupported(options.mimeType)) {
            options.mimeType = "audio/webm";
        }
        
        mediaRecorder = new MediaRecorder(stream, options);
        recordingChunks = [];

        mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) {
                recordingChunks.push(e.data);
            }
        };
        
        mediaRecorder.onstop = () => {
            recordedBlob = new Blob(recordingChunks, { type: "audio/webm" });
            stream.getTracks().forEach((track) => track.stop());
        };

        mediaRecorder.start();
        
        recordBtn.classList.remove("bg-zinc-800/80", "text-gray-400");
        recordBtn.classList.add("bg-red-500", "text-white", "recording-active");
        micIcon.classList.add("hidden");
        stopIcon.classList.remove("hidden");
        recordingStatus.textContent = "Recording...";
        submitBtn.classList.add("hidden");
        endInterviewBtn.disabled = true;
    });
}

function stopRecording() {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
        
        recordBtn.classList.remove("bg-red-500", "text-white", "recording-active");
        recordBtn.classList.add("bg-zinc-800/80", "text-gray-400");
        micIcon.classList.remove("hidden");
        stopIcon.classList.add("hidden");
        recordingStatus.textContent = "Recording complete";
        submitBtn.classList.remove("hidden");
        submitBtn.disabled = false;
    }
}


// ========== API FUNCTIONS ==========

const API_BASE_URL = window.location.protocol === "file:" ? "http://127.0.0.1:5001" : "";
const startInterviewApiUrl = `${API_BASE_URL}/start-interview`;


async function startInterview() {
    startInterviewBtn.classList.add("hidden");
    recordBtn.classList.remove("hidden");
    recordingStatus.textContent = "Connecting...";
    
    try {
        const response = await fetch(startInterviewApiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subject: currentSubject })
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            if (response.status === 502 && errData.question) {
                console.warn("Murf TTS unavailable; falling back to browser voice.");
                speakWithBrowserTTS(errData.question, () => {
                    endInterviewBtn.disabled = false;
                });
                return;
            }
            console.error("Start interview error:", response.status, errData);
            recordingStatus.textContent = errData.error || `Server error (${response.status})`;
            hideSpeakingBubble();
            recordBtn.classList.add("hidden");
            startInterviewBtn.classList.remove("hidden");
            return;
        }
        
        const contentType = response.headers.get("content-type");
        
        if (contentType && contentType.includes("text/plain")) {
            handleAudioStream(response, () => {
                endInterviewBtn.disabled = false;
            });
        } else {
            const data = await response.json();
            console.log("Question:", data.question);
            enableRecording();
            endInterviewBtn.disabled = false;
        }
    } catch (error) {
        recordingStatus.textContent = "Backend not connected";
        hideSpeakingBubble();
        recordBtn.classList.add("hidden");
        startInterviewBtn.classList.remove("hidden");
    }
}

const submitAnswerApiUrl = `${API_BASE_URL}/submit-answer`;


async function submitAnswer() {
    if (!recordedBlob) return;

    disableRecording();
    recordingStatus.textContent = "Submitting...";

    const formData = new FormData();
    formData.append("audio", recordedBlob, "answer.webm");

    try {
        const response = await fetch(submitAnswerApiUrl, {
            method: "POST",
            body: formData
        });

        const isComplete = response.headers.get('X-Interview-Complete') === 'true';
        const questionNumber = response.headers.get('X-Question-Number');

        if (questionNumber) {
            updateQuestionNumber(questionNumber);
        }

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            if (response.status === 502 && errData.question) {
                console.warn("Murf TTS unavailable; falling back to browser voice.");
                recordedBlob = null;
                recordingChunks = [];
                speakWithBrowserTTS(errData.question, () => {
                    if (isComplete) {
                        showFeedbackSection();
                    } else {
                        endInterviewBtn.disabled = false;
                    }
                });
                return;
            }
            console.error("Submit answer error:", response.status, errData);
            recordingStatus.textContent = errData.error || `Server error (${response.status})`;
            hideSpeakingBubble();
            enableRecording();
            return;
        }
        
        const contentType = response.headers.get("content-type");
        
        if (contentType && contentType.includes("text/plain")) {
            handleAudioStream(response, () => {
                recordedBlob = null;
                recordingChunks = [];
                
                if (isComplete) {
                    currentAudio.onended = () => {
                        isSpeaking = false;
                        hideSpeakingBubble();
                        showFeedbackSection();
                    };
                } else {
                    endInterviewBtn.disabled = false;
                }
            });
        } else {
            const data = await response.json();
            console.log("Response:", data);
            recordedBlob = null;
            recordingChunks = [];
            
            if (isComplete) {
                showFeedbackSection();
            } else {
                enableRecording();
                endInterviewBtn.disabled = false;
            }
        }
    } catch (error) {
        recordingStatus.textContent = "Connection error";
        hideSpeakingBubble();
        enableRecording();
    }
}



async function endInterview() {
    if (!confirm("End interview and get feedback?")) return;

    disableRecording();
    endInterviewBtn.disabled = true;
    recordingStatus.textContent = "Ending interview...";
    
    await getFeedback();
}

const getFeedbackApiUrl = `${API_BASE_URL}/get-feedback`;

async function getFeedback() {
    showFeedbackSection();
    getFeedbackBtn.textContent = "Generating...";
    getFeedbackBtn.disabled = true;

    try {
        const response = await fetch(getFeedbackApiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({})
        });
        
        const data = await response.json();
        
        if (data.success) {
            displayFeedback(data.feedback);
        }
    } catch (error) {
        getFeedbackBtn.textContent = "Error - Retry";
        getFeedbackBtn.disabled = false;
    }
}


// ========== EVENT LISTENERS ==========

subjectBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
        if (currentSubject === btn.dataset.subject) return;
        resetToWelcome();
        showInterviewPanel(btn.dataset.subject);
    });
});

startInterviewBtn.addEventListener("click", startInterview);

recordBtn.addEventListener("click", () => {
    if (isSpeaking || recordBtn.disabled) return;
    
    if (!mediaRecorder || mediaRecorder.state === "inactive") {
        startRecording();
    } else {
        stopRecording();
    }
});

submitBtn.addEventListener("click", submitAnswer);
endInterviewBtn.addEventListener("click", endInterview);
getFeedbackBtn.addEventListener("click", getFeedback);
newInterviewBtn.addEventListener("click", resetToWelcome);