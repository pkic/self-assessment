import React, { useEffect, useRef } from "react";
import { IconButton } from "../ui";
import { useTabScroll } from "./hooks/useTabScroll";
import "./TabNav.module.scss";
import {
  getContentTabs,
  getMetaTabs,
  type ContentTab,
  type SectionTab,
} from "./contentTabs";
import type { ShellCapabilities } from "../../assessment-engine/capabilities";

export interface TabNavProps {
  /** The methodology's own tabs: modules, or a subject form and levels. */
  modules: SectionTab[];
  currentTab: string | null;
  fullMode: boolean;
  onSelect: (tab: string) => void;
  /** Which shell tabs the profile enables; all of them when omitted. */
  capabilities?: ShellCapabilities;
}

const TabState: React.FC<{ state: NonNullable<ContentTab["state"]> }> = ({
  state,
}) => (
  <>
    <span className="pkimm-visually-hidden">, {state.label}</span>
    <span
      className={`pkimm-tabs__state pkimm-tabs__state--${state.kind}`}
      aria-hidden="true"
    />
  </>
);

export const TabNav: React.FC<TabNavProps> = ({
  modules,
  currentTab,
  fullMode,
  onSelect,
  capabilities,
}) => {
  const tabScroll = useTabScroll();
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const { scrollActiveIntoView } = tabScroll;

  useEffect(() => {
    scrollActiveIntoView(activeTabRef.current);
  }, [currentTab, fullMode, scrollActiveIntoView]);

  const tabRef = (tab: string) =>
    tab === currentTab ? activeTabRef : undefined;

  return (
    <div className="pkimm-tabs-scroller">
      <span
        className="pkimm-tabs-fade pkimm-tabs-fade--left"
        aria-hidden="true"
        data-visible={tabScroll.canScrollLeft}
      />
      {tabScroll.canScrollLeft && (
        <IconButton
          className="pkimm-tabs-arrow pkimm-tabs-arrow--left"
          label="Scroll tabs left"
          onClick={() => tabScroll.scrollByChunk(-1)}
        >
          ‹
        </IconButton>
      )}
      <nav
        className="pkimm-tabs"
        ref={tabScroll.ref as React.RefObject<HTMLElement>}
        aria-label="Assessment sections"
      >
        <div className="pkimm-tabs__group pkimm-tabs__group--content">
          {getContentTabs(modules, fullMode, capabilities).map((tab) => (
            <button
              key={tab.id}
              ref={tabRef(tab.id)}
              className={currentTab === tab.id ? "active" : ""}
              onClick={() => onSelect(tab.id)}
            >
              {tab.label}
              {tab.state ? <TabState state={tab.state} /> : null}
            </button>
          ))}
        </div>
        <div className="pkimm-tabs__group pkimm-tabs__group--meta">
          {getMetaTabs(capabilities).map((tab) => (
            <button
              key={tab.id}
              ref={tabRef(tab.id)}
              className={currentTab === tab.id ? "active" : ""}
              onClick={() => onSelect(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </nav>
      {tabScroll.canScrollRight && (
        <IconButton
          className="pkimm-tabs-arrow pkimm-tabs-arrow--right"
          label="Scroll tabs right"
          onClick={() => tabScroll.scrollByChunk(1)}
        >
          ›
        </IconButton>
      )}
      <span
        className="pkimm-tabs-fade pkimm-tabs-fade--right"
        aria-hidden="true"
        data-visible={tabScroll.canScrollRight}
      />
    </div>
  );
};
