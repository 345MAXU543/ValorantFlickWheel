import React, { Component, ErrorInfo, ReactNode, useLayoutEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { EditorView } from "./EditorView";
import { OverlayView } from "./OverlayView";

function detectMode(): "overlay" | "editor" {
  if (typeof window !== "undefined") {
    if (window.location.hash.includes("overlay")) return "overlay";
    try {
      if (getCurrentWindow().label === "overlay") return "overlay";
    } catch {
      // ignore if outside tauri runtime
    }
  }
  return "editor";
}

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("App render error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            height: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            padding: 24,
            background: "#080b12",
            color: "#FCA5A5",
            textAlign: "center",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 16 }}>介面發生執行錯誤</div>
          <div style={{ fontSize: 12, maxWidth: 560, wordBreak: "break-word" }}>
            {this.state.error.message}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const [mode] = useState<"overlay" | "editor">(detectMode);

  useLayoutEffect(() => {
    document.body.classList.remove("overlay-mode", "editor-mode");
    document.body.classList.add(mode === "overlay" ? "overlay-mode" : "editor-mode");
  }, [mode]);

  return (
    <AppErrorBoundary>
      {mode === "overlay" ? <OverlayView /> : <EditorView />}
    </AppErrorBoundary>
  );
};

export default App;
