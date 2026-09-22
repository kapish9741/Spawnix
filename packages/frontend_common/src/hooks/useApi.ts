import { useState, useEffect } from "react";
import { ApiResponse } from "@repo/common";

export function useFetchApi<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    setError(null);
    fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} (${res.statusText || "Error"})`);
        }
        const text = await res.text();
        if (!text) return null;
        try {
          return JSON.parse(text) as ApiResponse<T>;
        } catch {
          throw new Error("Invalid response format received from server");
        }
      })
      .then((json: ApiResponse<T> | null) => {
        if (isMounted) {
          if (json && json.success) {
            setData(json.data);
          } else if (json && !json.success) {
            const errMessage =
              typeof json.error === "string"
                ? json.error
                : json.error?.message || "Failed to load data";
            setError(errMessage);
          } else if (!json) {
            setError("Empty response from server");
          } else {
            setError("Failed to load data");
          }
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        if (isMounted) {
          setError(err.message || "Network Error");
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [url]);

  return { data, loading, error };
}
