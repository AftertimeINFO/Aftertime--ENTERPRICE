import { describe, expect, it } from "vitest";
import { childOf, formatSize, parentOf, vmPathsInLog } from "./vmFilePaths";

describe("vmPathsInLog", () => {
  it("finds the setup log the runner names on failure", () => {
    const lines = [
      "  |      | setup-virtual-prro-device.ps1 failed ",
      "  | (код 1, див.",
      "  | C:\\DEV2\\E2E\\vanessa\\logs\\issue-setup-20261126-090445\\setup-virtual-prro-device.log)",
    ];
    expect(vmPathsInLog(lines)).toEqual(["C:\\DEV2\\E2E\\vanessa\\logs\\issue-setup-20261126-090445\\setup-virtual-prro-device.log"]);
  });

  it("keeps the newest mention first and drops duplicates and host paths", () => {
    const lines = [
      "Принтер пише в C:\\DEV2\\E2E\\vanessa\\out\\ski-e2e-print.pdf.",
      "> D:\\DEV2\\E2E\\run-all.ps1 -Case close-reason",
      "дивись c:\\dev2\\e2e\\vanessa\\out\\ski-e2e-print.pdf",
      "C:\\Windows\\System32\\cmd.exe",
      "C:\\DEV2\\Stage\\progress.txt",
    ];
    expect(vmPathsInLog(lines)).toEqual(["C:\\DEV2\\Stage\\progress.txt", "c:\\dev2\\e2e\\vanessa\\out\\ski-e2e-print.pdf"]);
  });
});

describe("paths", () => {
  it("parent and child", () => {
    expect(parentOf("C:\\DEV2\\E2E\\vanessa\\logs\\a\\b.log")).toBe("C:\\DEV2\\E2E\\vanessa\\logs\\a");
    expect(childOf("C:\\DEV2\\Stage\\", "progress.txt")).toBe("C:\\DEV2\\Stage\\progress.txt");
  });
  it("sizes", () => {
    expect(formatSize(512)).toBe("512 Б");
    expect(formatSize(2048)).toBe("2.0 КБ");
  });
});
