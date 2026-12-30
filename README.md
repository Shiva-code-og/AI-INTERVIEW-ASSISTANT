# Interview Studio

An AI interview assistant built with Flask and vanilla JavaScript. Choose Python, Generative AI, HTML, CSS, Self Introduction or English. Answer five questions by voice or text, then review the conversation.

![Interview Studio topic picker and session overview](docs/interview-studio.png)

## Run locally

Use Python 3.10 or newer. From the directory containing `app.py`, run the following in PowerShell.

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe app.py
```

On macOS or Linux, use `python3 -m venv venv` and `venv/bin/python` for the last two commands.

Open [http://127.0.0.1:5001](http://127.0.0.1:5001). Flask renders the page and serves its assets. Opening the HTML file directly won't work.

## Try a session

1. Pick Python, leave sound on for spoken questions or mute it for a quiet demo, then select **Start interview**.
2. Type an answer or select **Record answer**. Stop recording and edit the transcript before submitting. Recording stops automatically after two minutes.
3. Finish all five questions or choose **End interview** to review the answers already submitted.
4. Expand a question to compare your answer with its review tip. Choose **New interview** to start again.

**Guided practice** works without keys. It includes 30 curated prompts and question-specific review tips. Typed practice works without a network connection once installed. There is no AI score in this mode.

**Adaptive interviews** use a curated opener, one Gemini request per follow-up and a final feedback request. A complete session takes five model requests. Feedback includes a score out of five and suggestions based on the submitted answers. If a follow-up request fails, the session switches to guided practice and keeps the answers. If scoring fails, you can retry from the review screen.

## Optional integrations

Copy `.env.example` to `.env` beside `app.py`, fill in the keys you want to use and restart Flask. Keep secrets out of Git.

| Setting | Enables |
| --- | --- |
| `GOOGLE_API_KEY` | Gemini follow-ups and scored feedback |
| `GEMINI_MODEL` | Overrides the default model, `gemini-3.5-flash-lite` |
| `ASSEMBLYAI_API_KEY` | Transcription of recorded answers through AssemblyAI |
| `MURF_API_KEY` | Spoken questions using Murf's Natalie voice |
| `SECRET_KEY` | A stable signing key shared across server workers |

Microphone access requires localhost or HTTPS and browser permission. Without AssemblyAI, compatible browsers offer dictation. Without Murf, the app uses browser speech synthesis. Browser speech services may send audio or text to the browser vendor. Typed answers remain available if voice features fail.

## Session handling

The browser holds a signed transcript in memory. The signature prevents modification and expires after two hours without a new turn. The transcript is readable by its holder. Refreshing the page clears the current interview. The server keeps no shared interview history. Configured services receive the data needed for their features, including answers for Gemini, recorded audio for AssemblyAI and question text for Murf.

Local runs generate a temporary signing key when `SECRET_KEY` is empty. Set a persistent random value for a deployment with multiple workers. Use HTTPS, restrict access and set request limits before exposing paid integrations publicly. On Linux, a sample server command is `gunicorn --workers 2 --threads 4 --timeout 120 app:app`.

## Tests

```sh
python -m unittest -v
node --check index.js
```

The tests use Flask's test client and simulated provider responses. They cover all six topics, interleaved sessions, early review, the five-answer limit, validation, provider failures, audio and transcription. No API keys are required.

The interface uses locally hosted [DM Sans](static/dm-sans-LICENSE.txt) and SVG artwork.
