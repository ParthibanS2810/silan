// Meeting awareness for the agent: what's coming up, and when to remind.
import { Type } from '@google/genai';
import { ToolNotFoundError, ToolValidationError } from './toolErrors.js';
import { listUpcomingMeetings, setMeetingReminder } from '../services/meetings.js';

function boundedInt(value, name, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ToolValidationError(`${name} must be an integer between ${min} and ${max}`);
  }
  return n;
}

export function getUpcomingMeetings(args = {}, context = {}) {
  const days = boundedInt(args.days, 'days', 7, 1, 60);
  const meetings = listUpcomingMeetings({
    days,
    limit: 10,
    profileId: context.profileId ?? 'owner',
  });
  return {
    count: meetings.length,
    windowDays: days,
    meetings,
  };
}

export function scheduleMeetingReminder(args = {}, context = {}) {
  const leadMinutes = boundedInt(args.leadMinutes, 'leadMinutes', 10, 0, 180);
  const meetingId = args.meetingId === undefined || args.meetingId === null || args.meetingId === ''
    ? undefined
    : Number(args.meetingId);

  if (meetingId !== undefined && (!Number.isInteger(meetingId) || meetingId < 1)) {
    throw new ToolValidationError('meetingId must be a positive integer');
  }

  try {
    return setMeetingReminder({
      meetingId,
      title: args.title,
      leadMinutes,
      profileId: context.profileId ?? 'owner',
    });
  } catch (error) {
    if (error?.status === 404) throw new ToolNotFoundError(error.message);
    if (error?.status === 400) throw new ToolValidationError(error.message);
    throw error;
  }
}

export const meetingToolDeclarations = [
  {
    name: 'getUpcomingMeetings',
    description:
      'List upcoming meetings with their start time, join URL and minutes remaining. Use for "what meetings do I have", "when is my next call", or before planning a day around meetings.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: {
          type: Type.INTEGER,
          description: 'How many days ahead to look (1-60). Default 7.',
        },
      },
    },
  },
  {
    name: 'scheduleMeetingReminder',
    description:
      'Set the lead time for a browser reminder before a meeting starts. Identify the meeting by id (preferred) or by title.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        meetingId: { type: Type.INTEGER, description: 'Meeting id from getUpcomingMeetings.' },
        title: { type: Type.STRING, description: 'Meeting title, when the id is unknown.' },
        leadMinutes: {
          type: Type.INTEGER,
          description: 'Minutes before the meeting to notify (0-180). Default 10.',
        },
      },
    },
  },
];

export default { getUpcomingMeetings, scheduleMeetingReminder, meetingToolDeclarations };
