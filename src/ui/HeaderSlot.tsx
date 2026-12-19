"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Slot = {
  node: HTMLElement | null;
  setNode: (node: HTMLElement | null) => void;
};

const HeaderSlotContext = createContext<Slot | null>(null);

/** Lets a page draw into the top bar, beside the workspace name. */
export function HeaderSlotProvider({ children }: { children: ReactNode }) {
  const [node, setNodeState] = useState<HTMLElement | null>(null);
  const setNode = useCallback((next: HTMLElement | null) => {
    setNodeState((current) => (current === next ? current : next));
  }, []);
  return <HeaderSlotContext.Provider value={{ node, setNode }}>{children}</HeaderSlotContext.Provider>;
}

/** The empty place in the top bar. Stays hidden until a page fills it. */
export function HeaderSlotAnchor({ className }: { className?: string }) {
  const slot = useContext(HeaderSlotContext);
  if (!slot) return null;
  return (
    <div
      ref={(node) => {
        slot.setNode(node);
      }}
      className={className}
    />
  );
}

/** Renders into the top bar. Nothing, until the anchor is on the page. */
export function HeaderSlot({ children }: { children: ReactNode }) {
  const slot = useContext(HeaderSlotContext);
  if (!slot?.node) return null;
  return createPortal(children, slot.node);
}
