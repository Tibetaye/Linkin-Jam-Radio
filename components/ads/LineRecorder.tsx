"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveRecordedLine } from "@/app/(app)/ads/actions";

type Line = { speaker: string; text: string };

// Free route for voices: the voice actor reads each line into the phone or computer microphone.
export function LineRecorder({
  scriptId,
  lines,
  recorded,
}: {
  scriptId: string;
  lines: Line[];
  recorded: boolean[];
}) {
  const router = useRouter();
  const [active, setActive] = useState<number | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  async function start(i: number) {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
        setSaving(i);
        const fd = new FormData();
        fd.set("scriptId", scriptId);
        fd.set("line", String(i));
        fd.set("audio", new File([blob], `line-${i + 1}`, { type: blob.type }));
        const res = await saveRecordedLine(fd);
        setSaving(null);
        if (!res.ok) setError(res.error);
        setVersion((v) => v + 1);
        router.refresh();
      };
      rec.current = r;
      r.start();
      setActive(i);
    } catch {
      setError("The microphone could not be opened. Allow microphone access for this site and try again.");
    }
  }

  function stop() {
    rec.current?.stop();
    rec.current = null;
    setActive(null);
  }

  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {lines.map((l, i) => (
          <li key={i} className="rounded-lg border border-slate-200 p-3" data-testid={`rec-line-${i}`}>
            <p className="text-xs font-medium text-brand-dark">
              {i + 1}. {l.speaker}
              {recorded[i] && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">✓ Recorded</span>}
            </p>
            <p lang="am" className="my-1 text-base">{l.text}</p>
            <div className="flex flex-wrap items-center gap-2">
              {active === i ? (
                <button type="button" className="btn bg-red-600 hover:bg-red-700" onClick={stop}>■ Stop and save</button>
              ) : (
                <button type="button" className="btn-ghost" onClick={() => start(i)} disabled={active !== null || saving !== null}>
                  ● {recorded[i] ? "Record again" : "Record"}
                </button>
              )}
              {saving === i && <span className="text-sm text-slate-500">Saving…</span>}
              {recorded[i] && active !== i && (
                <audio controls preload="none" src={`/api/ads/line/${scriptId}/${i}?r=${version}`} className="h-9" />
              )}
            </div>
          </li>
        ))}
      </ol>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
