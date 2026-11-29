"use client";

import { useRef, useState, useSyncExternalStore } from "react";

// Push-to-talk, no wake word: the microphone is open only while the button is held.
type Recognition = {
  lang: string; interimResults: boolean; start: () => void; stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const engine = () => (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;

export function useSpeech(onDone: (text: string) => void) {
  const supported = useSyncExternalStore(() => () => undefined, () => Boolean(engine()), () => false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const current = useRef<Recognition | null>(null);
  const heard = useRef("");

  function start() {
    const Engine = engine();
    if (!Engine || current.current) return;
    const recognition = new Engine();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    heard.current = "";
    // Every script is shown on screen.
    recognition.onresult = (event) => {
      heard.current = Array.from(event.results).map((result) => result[0].transcript).join(" ");
      setTranscript(heard.current);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => { current.current = null; setListening(false); if (heard.current.trim()) onDone(heard.current.trim()); };
    current.current = recognition;
    setTranscript("");
    setListening(true);
    recognition.start();
  }
  function stop() { current.current?.stop(); }
  return { supported, listening, transcript, start, stop };
}

export function say(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
