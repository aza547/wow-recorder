import { VideoCategory } from '../types/VideoCategory';
import Poller from './Poller';
import {
  testData2v2,
  testData3v3,
  testDataSoloShuffle,
  testDataRaid,
  testDataForeverRaid,
  testDataBattleground,
  testDataDungeon,
} from './testButtonData';
import CombatLogWatcher from '../parsing/CombatLogWatcher';

let testRunning = false;

const sendTestCombatLogLine = (
  watcher: CombatLogWatcher,
  line: string,
): void => {
  console.debug(
    '[test] Sending test combat log line to the Combat Log Parser',
    line,
  );

  watcher.handleLogLine(line);
};

/**
 * Return a combatlog formatted timestamp representing the current date/time
 * adjusted acording to `seconds` (which can be negative).
 */
const getAdjustedDate = (seconds = 0): string => {
  const now = new Date(new Date().getTime() + seconds * 1000);
  return `${now.getMonth() + 1}/${now.getDate()} ${now.toLocaleTimeString(
    'en-GB',
  )}.${now.getMilliseconds().toString().padStart(3, '0')}`;
};

/**
 * Feed some sample log lines to the watcher, as if they had been read from the
 * combat log. The last line ends the activity, so is sent after the duration.
 */
const runTest = (
  sampleLines: string[],
  testDuration: number,
  watcher: CombatLogWatcher,
  endTest: boolean,
) => {
  console.info('[test] User pressed the test button!');

  if (!endTest) {
    console.info(
      '[test] The test will NOT end on its own and needs to be stopped manually.',
    );
  }

  if (testRunning) {
    console.info('[test] Test already running, not starting test.');
    return;
  }

  if (!Poller.getInstance().isWowRunning()) {
    console.info("[test] WoW isn't running, not starting test.");
    return;
  }

  console.info('[test] WoW is running, starting test.');
  testRunning = true;

  const startDate = getAdjustedDate();
  const endDate = getAdjustedDate(testDuration);
  const testEndLine = `${endDate}  ${sampleLines[sampleLines.length - 1]}`;

  sampleLines.slice(0, -1).forEach((line) => {
    sendTestCombatLogLine(watcher, `${startDate}  ${line}`);
  });

  if (!endTest) {
    return;
  }

  setTimeout(() => {
    sendTestCombatLogLine(watcher, testEndLine);
    testRunning = false;
  }, testDuration * 1000);
};

// Raids need a longer test, as the default is to throw away an encounter < 15s.
const raidTestDuration = 20;
const defaultTestDuration = 5;

/**
 * Run a retail test for the given category.
 */
export const runRetailRecordingTest = (
  category: VideoCategory,
  watcher: CombatLogWatcher,
  endTest = true,
) => {
  let testLines: string[];
  let testDuration = defaultTestDuration;

  if (category === VideoCategory.TwoVTwo) {
    testLines = testData2v2;
  } else if (category === VideoCategory.ThreeVThree) {
    testLines = testData3v3;
  } else if (category === VideoCategory.SoloShuffle) {
    testLines = testDataSoloShuffle;
  } else if (category === VideoCategory.Raids) {
    testDuration = raidTestDuration;
    testLines = testDataRaid;
  } else if (category === VideoCategory.Battlegrounds) {
    testLines = testDataBattleground;
  } else if (category === VideoCategory.MythicPlus) {
    testLines = testDataDungeon;
  } else {
    console.warn('[test] No retail test for category', category);
    return;
  }

  runTest(testLines, testDuration, watcher, endTest);
};

/**
 * Run a Forever test, which is always a raid encounter.
 */
export const runForeverRecordingTest = (
  watcher: CombatLogWatcher,
  endTest = true,
) => {
  runTest(testDataForeverRaid, raidTestDuration, watcher, endTest);
};

/**
 * Function to invoke if the user clicks the "run a test" button
 * in the GUI. Uses some sample log lines from 2v2.txt.
 */
export const runClassicRecordingTest = (
  parser: CombatLogWatcher,
  endTest = true,
) => {
  console.info('[test] User pressed the test button!');

  if (!endTest) {
    console.info(
      '[test] The test will NOT end on its own and needs to be stopped manually.',
    );
  }

  if (testRunning) {
    console.info('[test] Test already running, not starting test.');
    return;
  }

  if (!Poller.getInstance().isWowRunning()) {
    console.info("[test] WoW isn't running, not starting test.");
    return;
  }

  console.info('[test] WoW is running, starting test.');
  testRunning = true;

  // This inserts a test date so that the recorder doesn't confuse itself with
  // dates too far in the past. This happens when a recording doesn't end on its own
  // and we forcibly stop it using `new Date()` instead of the date from a log line
  // that ends an activity.
  const startDate = getAdjustedDate();
  const endDate = getAdjustedDate(20);

  const testLines = [
    `${startDate}  ZONE_CHANGE,562,"Blade's Edge Arena",0`,
    `${startDate}  SPELL_AURA_APPLIED,Player-4811-0381F1C0,"Sperge-Giantstalker",0x512,0x0,Player-4811-0381F1C0,"Sperge-Giantstalker",0x512,0x0,47436,"Battle Shout",0x1,BUFF`,
    `${startDate}  SPELL_AURA_APPLIED,Player-4811-036B0F06,"Alexpals-Giantstalker",0x511,0x0,Player-4811-0381F1C0,"Sperge-Giantstalker",0x10512,0x0,53563,"Beacon of Light",0x2,BUFF`,
    `${startDate}  SPELL_AURA_APPLIED,Player-4476-043F3626,"Jungledck-Gehennas",0x548,0x0,Player-4476-043F3626,"Jungledck-Gehennas",0x548,0x0,43308,"Find Fish",0x1,BUFF`,
    `${startDate}  SPELL_AURA_APPLIED,Player-4476-045C7252,"Notyourlock-Gehennas",0x548,0x0,Player-4476-045C7252,"Notyourlock-Gehennas",0x548,0x0,47893,"Fel Armor",0x20,BUFF`,
    `${startDate}  SPELL_CAST_SUCCESS,Player-4811-036B0F06,"Alexpals-Giantstalker",0x511,0x0,Player-4811-0381F1C0,"Sperge-Giantstalker",0x10512,0x0,48825,"Holy Shock",0x2,Player-4811-036B0F06,0000000000000000,100,100,1102,1538,19409,0,15978,18109,790,6243.86,265.41,0,2.3130,200`,
    `${startDate}  UNIT_DIED,0000000000000000,nil,0x80000000,0x80000000,Player-4476-043F3626,"Jungledck-Gehennas",0x548,0x0`,
  ];

  testLines.forEach((line) => sendTestCombatLogLine(parser, line));

  if (!endTest) {
    return;
  }

  const testArenaEndLine = `${endDate}  UNIT_DIED,0000000000000000,nil,0x80000000,0x80000000,Player-4476-045C7252,"Notyourlock-Gehennas",0x10548,0x0`;

  setTimeout(() => {
    sendTestCombatLogLine(parser, testArenaEndLine);
    testRunning = false;
  }, 5 * 1000);
};
