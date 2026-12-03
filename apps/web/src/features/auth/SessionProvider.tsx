import { useEffect, useState, type ReactNode } from "react";
import type { AuthService } from "../../lib/services";
import { SessionContext, type SessionState } from "./session";

export function SessionProvider({
  service,
  children,
}: {
  service: AuthService | null;
  children: ReactNode;
}) {
  const [state, setState] = useState<SessionState>({
    status: service ? "loading" : "unavailable",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!service) return;
    let disposed = false;
    let eventReceived = false;
    function update(userId: string | null) {
      if (!disposed)
        setState(
          userId
            ? { status: "authenticated", userId }
            : { status: "anonymous" },
        );
    }
    const unsubscribe = service.subscribe((userId) => {
      eventReceived = true;
      update(userId);
    });
    void service.restore().then(
      (userId) => {
        if (!eventReceived) update(userId);
      },
      () => {
        if (!disposed && !eventReceived) setState({ status: "error" });
      },
    );
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [service, attempt]);

  return (
    <SessionContext.Provider
      value={{
        state,
        service,
        retry() {
          setState({ status: "loading" });
          setAttempt((value) => value + 1);
        },
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
