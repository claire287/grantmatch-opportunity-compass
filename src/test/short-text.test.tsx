import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShortText, niceDate } from "@/components/grantmatch/parts";

const long = "First sentence about the call. Second sentence with more detail. " + "Further boilerplate text. ".repeat(30).trim();

describe("shorter grant text", () => {
  it("shows the opening sentences with a Read more toggle", () => {
    render(<ShortText text={long} limit={80} />);
    expect(screen.getByText("First sentence about the call. Second sentence with more detail.")).toBeTruthy();
    fireEvent.click(screen.getByText("Read more"));
    expect(screen.getByText(long)).toBeTruthy();
    expect(screen.getByText("Show less")).toBeTruthy();
  });
  it("leaves short text alone", () => {
    render(<ShortText text="Short." />);
    expect(screen.queryByText("Read more")).toBeNull();
  });
  it("formats dates for people", () => { expect(niceDate("2027-03-05")).toBe("5 Mar 2027"); expect(niceDate("Not announced")).toBe("Not announced"); });
});
