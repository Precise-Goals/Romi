import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  ErrorBanner,
  GlassButton,
  GlassChip,
  GlassSurface,
  OfflineBanner,
} from "@/components/glass";

describe("Glass Components - Monochromatic System", () => {
  it("renders GlassButton with monochrome primary styling", () => {
    render(<GlassButton variant="primary">Continue</GlassButton>);
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button.className).toContain("bg-black");
    expect(button.className).toContain("text-white");
    expect(button.className).not.toContain("saffron");
  });

  it("renders GlassButton with monochrome danger and secondary variants", () => {
    const { rerender } = render(
      <GlassButton variant="danger">Delete</GlassButton>,
    );
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button.className).toContain("bg-neutral-900");
    expect(button.className).not.toContain("#C62828");

    rerender(
      <GlassButton variant="secondary" rounded="card">
        Profile
      </GlassButton>,
    );
    expect(button.className).toContain("rounded-[var(--radius-card)]");
  });

  it("renders GlassChip with monochromatic variants", () => {
    render(
      <GlassChip variant="default" size="sm">
        Purple Line
      </GlassChip>,
    );
    const chip = screen.getByText("Purple Line");
    expect(chip.className).toContain("rounded-[var(--radius-pill)]");
    expect(chip.className).toContain("liquid-glass");
  });

  it("renders GlassSurface with concentric radii", () => {
    const { container } = render(
      <GlassSurface variant="sheet">
        <p>Sheet content</p>
      </GlassSurface>,
    );
    const surface = container.firstChild as HTMLElement;
    expect(surface.className).toContain("rounded-[var(--radius-sheet)]");
  });

  it("renders ErrorBanner with minimal monochrome borders and no red background", () => {
    render(
      <ErrorBanner
        code="ERR_AUTH"
        title="Session check unavailable"
        message="Please check your connection."
      />,
    );
    const banner = screen.getByRole("alert");
    expect(banner.className).toContain("border-neutral-900/20");
    expect(banner.className).not.toContain("border-[var(--danger)]");
    expect(screen.getByText("ERR_AUTH")).toBeDefined();
    expect(screen.getByText("Session check unavailable")).toBeDefined();
  });

  it("renders OfflineBanner when offline is true", () => {
    render(<OfflineBanner isOffline={true} message="Offline notice" />);
    const banner = screen.getByRole("status");
    expect(banner.className).toContain("border-neutral-900/15");
    expect(screen.getByText("Offline notice")).toBeDefined();
  });
});
