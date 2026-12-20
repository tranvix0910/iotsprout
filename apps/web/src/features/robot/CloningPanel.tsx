"use client";
import { useEffect, useRef, useState } from "react";
import { browserLink } from "../iot/link";
import { autopilot, recorder, train, type Broker, type Model, type Sample } from "./cloning";

/** The page's broker link as the small view cloning.ts needs. */
function linkBroker(): Broker {
  const link = browserLink();
  return {
    onMessage: (fn) => link.onMessage(fn),
    send: (topic, payload) => link.publish(topic, payload),
  };
}

/**
 * A12 behaviour cloning in the page: record the camera frames with the steering the car
 * shares on "drive/turn", train a linear model on them (cloning.ts), then let the model drive by
 * publishing "drive/cmd" for every frame. Everything runs here, outside the firmware.
 */
export function CloningPanel({ running }: { running: boolean }) {
  const [recording, setRecording] = useState(false);
  const [count, setCount] = useState(0);
  const [model, setModel] = useState<Model>();
  const [driving, setDriving] = useState(false);
  const [error, setError] = useState<string>();
  const samples = useRef<Sample[]>([]);

  useEffect(() => {
    if (!recording || !running) return;
    const r = recorder(linkBroker(), samples.current);
    const t = setInterval(() => setCount(samples.current.length), 250);
    return () => {
      r.stop();
      clearInterval(t);
      setCount(samples.current.length);
    };
  }, [recording, running]);

  useEffect(() => {
    if (!driving || !running || !model) return;
    return autopilot(linkBroker(), model);
  }, [driving, running, model]);

  const doTrain = () => {
    try {
      setModel(train(samples.current));
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const btn = "rounded-md border border-stone-600 px-2 py-0.5 disabled:opacity-50";
  return (
    <section
      aria-label="Behaviour cloning"
      className="flex flex-col gap-2 text-sm"
      data-testid="cloning"
    >
      <h3 className="font-semibold text-stone-200">Behaviour cloning</h3>
      <p className="text-xs text-stone-400">
        1. Run and record while the car drives itself. 2. Train. 3. Let the model drive.
      </p>
      <label className="flex items-center gap-2 text-stone-300">
        <input
          type="checkbox"
          checked={recording}
          disabled={!running || driving}
          onChange={(e) => setRecording(e.target.checked)}
          data-testid="cloning-record"
        />
        Record pictures and steering
      </label>
      <p data-testid="cloning-samples" data-count={count} className="text-xs text-stone-400">
        {count} samples recorded
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btn}
          disabled={recording || count === 0}
          onClick={doTrain}
          data-testid="cloning-train"
        >
          Train model
        </button>
        <button
          type="button"
          className={btn}
          disabled={recording || !count}
          onClick={() => {
            samples.current = [];
            setCount(0);
            setModel(undefined);
            setDriving(false);
          }}
        >
          Clear
        </button>
      </div>
      {model && (
        <p role="status" data-testid="cloning-model" className="text-xs text-stone-300">
          Trained on {count} samples ({model.weights.length} weights).
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-amber-300">
          {error}
        </p>
      )}
      <label className="flex items-center gap-2 text-stone-300">
        <input
          type="checkbox"
          checked={driving}
          disabled={!model || !running || recording}
          onChange={(e) => setDriving(e.target.checked)}
          data-testid="cloning-drive"
        />
        Model drives (publishes drive/cmd)
      </label>
    </section>
  );
}
