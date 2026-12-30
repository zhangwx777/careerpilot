import { useLayoutEffect, useState } from "react";
import type { Page } from "../types";

export function usePagedList<T>(load: (signal: AbortSignal) => Promise<Page<T>>) {
  const [data, setData] = useState<Page<T> | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setData(null);
    setError("");
    load(signal)
      .then((result) => { if (!signal.aborted) setData(result); })
      .catch((reason: Error) => {
        if (!signal.aborted) setError(reason.message || "读取失败，请重试");
      });
    return () => controller.abort();
  }, [load, revision]);

  return { data, setData, error, reload: () => setRevision((value) => value + 1) };
}
