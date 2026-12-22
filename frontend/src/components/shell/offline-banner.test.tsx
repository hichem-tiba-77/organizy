import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { probe } from "@/lib/connection";

import { OfflineBanner } from "./offline-banner";

const NOW = Date.parse("2026-12-10T13:05:00Z");
let client: QueryClient;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  client = new QueryClient();
});
afterEach(() => {
  act(() => onlineManager.setOnline(true));
  vi.useRealTimers();
});

const show = (extra?: React.ReactNode) =>
  render(
    <QueryClientProvider client={client}>
      <OfflineBanner />
      {extra}
    </QueryClientProvider>,
  );
const goOffline = () => act(() => onlineManager.setOnline(false));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/** A loaded part of the screen (`minutesAgo` old). */
function Loaded({ name, minutesAgo }: { name: string; minutesAgo: number }) {
  useQuery({
    queryKey: [name],
    queryFn: () => ({}),
    initialData: {},
    initialDataUpdatedAt: NOW - minutesAgo * 60_000,
    staleTime: Infinity,
  });
  return null;
}

describe("OfflineBanner", () => {
  it("says from when the oldest part of this screen is, in Algiers time", () => {
    client.setQueryData(["another screen"], {});
    show(
      <>
        <Loaded name="meta" minutesAgo={0} />
        <Loaded name="agenda" minutesAgo={30} />
      </>,
    );
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    goOffline();
    wait(2_000);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Offline: showing your last data from 13:35.",
    );
    act(() => onlineManager.setOnline(true));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("stays quiet for a one-second blip", () => {
    show();
    goOffline();
    wait(1_000);
    act(() => onlineManager.setOnline(true));
    wait(5_000);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("offers to log in when the login in front of the server has expired", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ type: "opaqueredirect", ok: false }),
    );
    show(<Loaded name="meta" minutesAgo={0} />);
    await act(() => probe());
    wait(2_000);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your login has expired. Showing your last data from 14:05.",
    );
    expect(screen.getByRole("button", { name: "Log in" })).toBeVisible();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    await act(() => probe());
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("says so when part of the page was never loaded", () => {
    function NeverLoaded() {
      useQuery({ queryKey: ["person", "p9"], queryFn: () => null });
      return null;
    }
    goOffline();
    show(
      <>
        <Loaded name="meta" minutesAgo={0} />
        <NeverLoaded />
      </>,
    );
    wait(2_000);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Some of this page wasn’t downloaded.",
    );
  });
});
