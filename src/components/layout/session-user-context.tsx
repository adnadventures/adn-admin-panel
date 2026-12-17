"use client";

import * as React from "react";
import type { Role } from "@/types/roles";

type SessionUserInfo = {
  uid: string;
  role: Role | "anon";
};

const SessionUserContext = React.createContext<SessionUserInfo>({
  uid: "anon",
  role: "anon",
});

export function SessionUserProvider({
  uid,
  role,
  children,
}: SessionUserInfo & { children: React.ReactNode }) {
  const value = React.useMemo(() => ({ uid, role }), [uid, role]);
  return (
    <SessionUserContext.Provider value={value}>
      {children}
    </SessionUserContext.Provider>
  );
}

export function useSessionUser(): SessionUserInfo {
  return React.useContext(SessionUserContext);
}
