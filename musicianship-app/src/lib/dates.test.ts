import { describe, expect, it } from 'vitest';
import { addDays, allChallengeDates, challengeDay, dateForChallengeDay, daysBetween, isValidYmd, scheduledAssessment, upcomingAssessments, weekday, localYmd, weekStart } from './dates';

describe('challenge calendar', () => {
  it('has exactly 365 unique dates from Jan 1 to Dec 31 2027', () => {
    const dates = allChallengeDates();
    expect(dates).toHaveLength(365);
    expect(new Set(dates).size).toBe(365);
    expect(dates[0]).toBe('2027-01-01');
    expect(dates[364]).toBe('2027-12-31');
    expect(dates.every(isValidYmd)).toBe(true);
  });

  it('maps every date to its challenge day and back', () => {
    allChallengeDates().forEach((d, i) => {
      expect(challengeDay(d)).toBe(i + 1);
      expect(dateForChallengeDay(i + 1)).toBe(d);
    });
  });

  it('returns 0 before the start and null after the end', () => {
    expect(challengeDay('2026-12-31')).toBe(0);
    expect(challengeDay('2026-12-14')).toBe(0);
    expect(challengeDay('2028-01-01')).toBeNull();
  });

  it('crosses DST boundaries without drift', () => {
    // US DST 2027: Mar 14 and Nov 7
    expect(challengeDay('2027-03-14')).toBe(73);
    expect(challengeDay('2027-03-15')).toBe(74);
    expect(challengeDay('2027-11-07')).toBe(311);
    expect(challengeDay('2027-11-08')).toBe(312);
  });

  it('works for leap-year starts (logic is calendar-based, not 365-day-year based)', () => {
    expect(challengeDay('2028-02-29', '2028-01-01')).toBe(60);
    expect(challengeDay('2028-12-30', '2028-01-01')).toBe(365);
    expect(challengeDay('2028-12-31', '2028-01-01')).toBeNull();
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
  });

  it('validates dates', () => {
    expect(isValidYmd('2027-02-29')).toBe(false);
    expect(isValidYmd('2028-02-29')).toBe(true);
    expect(isValidYmd('2027-13-01')).toBe(false);
    expect(isValidYmd('nope')).toBe(false);
  });

  it('localYmd uses local calendar fields', () => {
    expect(localYmd(new Date(2027, 0, 1, 23, 59))).toBe('2027-01-01');
    expect(localYmd(new Date(2027, 0, 2, 0, 1))).toBe('2027-01-02');
  });

  it('computes weekdays and week starts', () => {
    expect(weekday('2027-01-01')).toBe(5); // Friday
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
  });
});

describe('assessment schedule', () => {
  it('places the final assessment on Dec 31', () => {
    expect(scheduledAssessment('2027-12-31')).toBe('final');
  });
  it('places quarterly assessments at quarter ends', () => {
    expect(scheduledAssessment('2027-03-31')).toBe('quarterly');
    expect(scheduledAssessment('2027-06-30')).toBe('quarterly');
    expect(scheduledAssessment('2027-09-30')).toBe('quarterly');
  });
  it('places monthly assessments at other month ends', () => {
    expect(scheduledAssessment('2027-01-31')).toBe('monthly'); // also a Sunday: monthly wins
    expect(scheduledAssessment('2027-02-28')).toBe('monthly');
  });
  it('places weekly assessments on Sundays from the first full week', () => {
    expect(scheduledAssessment('2027-01-03')).toBeNull(); // day 3, too early
    expect(scheduledAssessment('2027-01-10')).toBe('weekly');
  });
  it('counts the year totals', () => {
    const all = allChallengeDates().map((d) => scheduledAssessment(d));
    expect(all.filter((k) => k === 'final')).toHaveLength(1);
    expect(all.filter((k) => k === 'quarterly')).toHaveLength(3);
    expect(all.filter((k) => k === 'monthly')).toHaveLength(8);
    expect(all.filter((k) => k === 'weekly').length).toBeGreaterThan(45);
  });
  it('lists upcoming assessments from before the start', () => {
    const up = upcomingAssessments('2026-12-14', 2);
    expect(up[0]).toEqual({ date: '2027-01-10', kind: 'weekly' });
  });
});
