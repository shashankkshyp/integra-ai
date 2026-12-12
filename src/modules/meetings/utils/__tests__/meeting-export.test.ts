import assert from "node:assert/strict";
import test from "node:test";
import { createMeetingJson, createMeetingMarkdown, getMeetingExportFilename, sanitizeMeetingFilename } from "../meeting-export";

const meeting = { id: "meeting-1", name: "Planning / Q1 \u{1F680}", startedAt: new Date("2026-12-12T10:00:00.000Z"), duration: 125, summary: "## Overview\nDiscussed the plan.", agent: { id: "agent-1", name: "Atlas" } } as never;
const transcript = [{ speaker_id: "user-1", type: "speech", text: "Hello", start_ts: 65000, stop_ts: 70000, user: { name: "Alex" } }];

test("formats markdown with summary and full timestamped transcript", () => {
  const markdown = createMeetingMarkdown(meeting, transcript);
  assert.match(markdown, /# Planning \/ Q1 \u{1F680}/u);
  assert.match(markdown, /## Overview/);
  assert.match(markdown, /\*\*\[01:05\] Alex:\*\* Hello/);
});

test("preserves transcript entries in structured JSON", () => {
  const exported = createMeetingJson(meeting, transcript);
  assert.deepEqual(exported.transcript, transcript);
  assert.equal(exported.meeting.duration, 125);
});

test("handles unavailable transcripts and empty summaries", () => {
  const emptyMeeting = { ...meeting, summary: null } as never;
  assert.match(createMeetingMarkdown(emptyMeeting, []), /No summary is available/);
  assert.match(createMeetingMarkdown(emptyMeeting, []), /No transcript is available/);
  assert.deepEqual(createMeetingJson(emptyMeeting, []).transcript, []);
});

test("sanitizes reserved filename characters and keeps unicode", () => {
  assert.equal(sanitizeMeetingFilename('A/:*?"<>| \u{1F680}'), "A-------- \u{1F680}");
  assert.equal(getMeetingExportFilename({ ...meeting, name: "" } as never, "md"), "meeting-2026-12-12.md");
});
