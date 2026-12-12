import { format } from "date-fns";

import type { MeetingGetOne } from "../types";
import { formatTranscriptTimestamp } from "../ui/components/format-transcript-timestamp";
import { formatDuration } from "@/lib/utils";

export type MeetingTranscriptEntry = {
  speaker_id: string;
  type: string;
  text: string;
  start_ts: number;
  stop_ts: number;
  user?: { name?: string | null };
  [key: string]: unknown;
};

const INVALID_FILENAME_CHARACTERS = /[\\/:*?"<>|]/g;
const MAX_FILENAME_LENGTH = 120;

export const sanitizeMeetingFilename = (name: string): string => {
  const sanitized = name
    .replace(INVALID_FILENAME_CHARACTERS, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");

  return (sanitized || "meeting").slice(0, MAX_FILENAME_LENGTH).trim() || "meeting";
};

const getMeetingDate = (meeting: MeetingGetOne) =>
  meeting.startedAt ? format(meeting.startedAt, "yyyy-MM-dd") : "unknown-date";

export const getMeetingExportFilename = (
  meeting: MeetingGetOne,
  extension: "md" | "json"
) => `${sanitizeMeetingFilename(meeting.name)}-${getMeetingDate(meeting)}.${extension}`;

export const createMeetingMarkdown = (
  meeting: MeetingGetOne,
  transcript: readonly MeetingTranscriptEntry[]
): string => {
  const date = meeting.startedAt ? format(meeting.startedAt, "PPP") : "Not available";
  const duration = meeting.duration ? formatDuration(meeting.duration) : "Not available";
  const summary = typeof meeting.summary === "string" && meeting.summary.trim()
    ? meeting.summary.trim()
    : "No summary is available.";

  const transcriptMarkdown = transcript.length
    ? transcript.map((entry) => {
        const timestamp = formatTranscriptTimestamp(entry.start_ts) ?? "--:--";
        const speaker = entry.user?.name?.trim() || entry.speaker_id || "Unknown speaker";
        return `- **[${timestamp}] ${speaker}:** ${entry.text}`;
      }).join("\n")
    : "_No transcript is available for this meeting._";

  return [
    `# ${meeting.name || "Untitled meeting"}`,
    "",
    "## Meeting details",
    `- **Date:** ${date}`,
    `- **Duration:** ${duration}`,
    `- **Agent:** ${meeting.agent.name}`,
    "",
    "## Summary",
    summary,
    "",
    "## Transcript",
    transcriptMarkdown,
    "",
  ].join("\n");
};

export const createMeetingJson = (
  meeting: MeetingGetOne,
  transcript: readonly MeetingTranscriptEntry[]
) => ({
  meeting: {
    id: meeting.id,
    name: meeting.name,
    date: meeting.startedAt?.toISOString() ?? null,
    duration: meeting.duration ?? null,
  },
  agent: meeting.agent,
  summary: meeting.summary ?? null,
  transcript: [...transcript],
});

export const downloadMeetingExport = (
  content: string,
  filename: string,
  contentType: string
) => {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
