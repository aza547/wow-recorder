import { Phrase } from 'localisation/phrases';
import { defaultAudioTrack } from 'main/constants';
import { AudioSource, AudioSourceType, CharacterFilter } from 'main/types';

export type ConfigurationSchema = {
  storagePath: string;
  bufferStoragePath: string;
  separateBufferPath: boolean;
  retailLogPath: string;
  retailPtrLogPath: string;
  classicLogPath: string;
  classicPtrLogPath: string;
  eraLogPath: string;
  foreverLogPath: string;
  storageLimit: boolean;
  maxStorage: number;
  monitorIndex: number;
  selectedCategory: number;
  audioSources: AudioSource[];
  minEncounterDuration: number;
  startUp: boolean;
  startMinimized: boolean;
  obsOutputResolution: string;
  customResolution: boolean;
  customOutputResolution: string;
  obsFPS: number;
  obsForceMono: boolean;
  obsQuality: string;
  obsCaptureMode: string; // 'window_capture' or 'game_capture' or 'monitor_capture'
  obsRecEncoder: string;
  recordRetail: boolean;
  recordRetailPtr: boolean;
  recordClassic: boolean;
  recordClassicPtr: boolean;
  recordEra: boolean;
  recordForever: boolean;
  recordRaids: boolean;
  recordDungeons: boolean;
  recordTwoVTwo: boolean;
  recordThreeVThree: boolean;
  recordFiveVFive: boolean;
  recordSkirmish: boolean;
  recordSoloShuffle: boolean;
  recordBattlegrounds: boolean;
  captureCursor: boolean;
  pipewireRestoreToken: string | null;
  minKeystoneLevel: number;
  recordChallengeModes: boolean;
  minRaidDifficulty: string;
  minimizeOnQuit: boolean;
  minimizeToTray: boolean;
  chatOverlayEnabled: boolean;
  chatOverlayOwnImage: boolean;
  chatOverlayOwnImagePath: string;
  chatOverlayScale: number;
  chatOverlayXPosition: number;
  chatOverlayYPosition: number;
  chatOverlayCropX: number;
  chatOverlayCropY: number;
  deathMarkers: number;
  encounterMarkers: boolean;
  roundMarkers: boolean;
  pushToTalk: boolean;
  pushToTalkKey: number;
  pushToTalkMouseButton: number;
  pushToTalkModifiers: string;
  pushToTalkReleaseDelay: number;
  obsAudioSuppression: boolean;
  raidOverrun: number;
  dungeonOverrun: number;
  cloudStorage: boolean;
  cloudUpload: boolean;
  cloudUploadRetail: boolean;
  cloudUploadClassic: boolean;
  cloudUploadForever: boolean;
  cloudUploadRateLimit: boolean;
  cloudUploadRateLimitMbps: number;
  cloudAccountName: string;
  cloudAccountPassword: string;
  cloudGuildName: string;
  cloudUpload2v2: boolean;
  cloudUpload3v3: boolean;
  cloudUpload5v5: boolean;
  cloudUploadSkirmish: boolean;
  cloudUploadSoloShuffle: boolean;
  cloudUploadDungeons: boolean;
  cloudUploadRaids: boolean;
  cloudUploadCalibrationChamber: boolean;
  cloudUploadBattlegrounds: boolean;
  cloudUploadRaidMinDifficulty: string;
  cloudUploadDungeonMinLevel: number;
  cloudUploadClips: boolean;
  language: string;
  hideEmptyCategories: boolean;
  hardwareAcceleration: boolean;
  recordCurrentRaidEncountersOnly: boolean;
  recordCalibrationChamber: boolean;
  uploadCurrentRaidEncountersOnly: boolean;
  forceSdr: boolean;
  videoSourceScale: number;
  videoSourceXPosition: number;
  videoSourceYPosition: number;
  manualRecord: boolean;
  manualRecordHotKey: number;
  manualRecordHotKeyModifiers: string;
  manualRecordSoundAlert: boolean;
  saveReplayBufferHotKey: number;
  saveReplayBufferHotKeyModifiers: string;
  startFromReplayBufferHotKey: number;
  startFromReplayBufferHotKeyModifiers: string;
  manualRecordUpload: boolean;
  customReplayBuffer: boolean;
  customReplayBufferLength: number;
  firstTimeSetup: boolean;
  chatUserNameAgreed: string;
  validateLogPaths: boolean;
  hevcTranscodeEnabled: boolean;
  hevcTranscodeCacheSizeGb: number;
  validateNtfs: boolean;
  characterUploadFilters: CharacterFilter[];
  showAllGamesLogPathSettings: boolean;
  latestSeasonName: string;
};

export type ConfigurationSchemaKey = keyof ConfigurationSchema;

/**
 * Config schema. The descriptions included here may get displayed in the UI.
 */
export const configSchema = {
  storagePath: {
    description: Phrase.StoragePathDescription,
    type: 'string',
    default: '',
  },
  separateBufferPath: {
    description: Phrase.SeparateBufferPathDescription,
    type: 'boolean',
    default: false,
  },
  bufferStoragePath: {
    description: Phrase.BufferStoragePathDescription,
    type: 'string',
    default: '',
  },
  retailLogPath: {
    description: Phrase.RetailLogPathDescription,
    type: 'string',
    default: '',
  },
  classicLogPath: {
    description: Phrase.ClassicLogPathDescription,
    type: 'string',
    default: '',
  },
  classicPtrLogPath: {
    description: Phrase.ClassicPtrLogPathDescription,
    type: 'string',
    default: '',
  },
  eraLogPath: {
    description: Phrase.EraLogPathDescription,
    type: 'string',
    default: '',
  },
  retailPtrLogPath: {
    description: Phrase.RetailPtrLogPathDescription,
    type: 'string',
    default: '',
  },
  foreverLogPath: {
    description: Phrase.ForeverLogPathDescription,
    type: 'string',
    default: '',
  },
  storageLimit: {
    description: Phrase.StorageLimitDescription,
    type: 'boolean',
    default: true,
  },
  maxStorage: {
    description: Phrase.MaxStorageDescription,
    type: 'integer',
    default: 50,
    minimum: 0,
  },
  monitorIndex: {
    description: Phrase.MonitorIndexDescription,
    type: 'integer',
    default: 0,
    minimum: 1,
    maximum: 4,
  },
  selectedCategory: {
    description: Phrase.SelectedCategoryDescription,
    type: 'integer',
    default: 1,
  },
  audioSources: {
    description: Phrase.AudioProcessDevicesDescription,
    type: 'array',
    default: [
      {
        id: 'WCR Audio Source 1',
        friendly: 'default',
        device: 'default',
        volume: 1,
        type: AudioSourceType.OUTPUT,
        tracks: defaultAudioTrack,
      },
      {
        id: 'WCR Audio Source 2',
        friendly: 'default',
        device: 'default',
        volume: 1,
        type: AudioSourceType.INPUT,
        tracks: defaultAudioTrack,
      },
    ],
  },
  minEncounterDuration: {
    description: Phrase.MinEncounterDurationDescription,
    type: 'integer',
    default: 15,
    maximum: 10000,
  },
  startUp: {
    description: Phrase.StartUpDescription,
    type: 'boolean',
    default: false,
  },
  startMinimized: {
    description: Phrase.StartMinimizedDescription,
    type: 'boolean',
    default: false,
  },
  obsOutputResolution: {
    description: Phrase.ObsOutputResolutionDescription,
    type: 'string',
    default: '1920x1080',
  },
  customResolution: {
    description: Phrase.CustomResolutionDescription,
    type: 'boolean',
    default: false,
  },
  customOutputResolution: {
    description: Phrase.CustomResolutionDescription,
    type: 'string',
    default: '1920x1080',
  },
  obsFPS: {
    description: Phrase.ObsFPSDescription,
    type: 'integer',
    default: 60,
    minimum: 10,
    maximum: 60,
  },
  obsForceMono: {
    description: Phrase.ObsForceMonoDescription,
    type: 'boolean',
    default: true,
  },
  obsQuality: {
    description: Phrase.ObsQualityDescription,
    type: 'string',
    default: 'Moderate',
  },
  obsCaptureMode: {
    description: Phrase.ObsCaptureModeDescription,
    descriptionLinux: Phrase.ObsCaptureModeDescriptionLinux,
    type: 'string',
    default: 'window_capture',
  },
  obsRecEncoder: {
    description: Phrase.ObsRecEncoderDescription,
    type: 'string',
    default: 'obs_x264',
  },
  recordRetail: {
    description: Phrase.RecordRetailDescription,
    type: 'boolean',
    default: false,
  },
  recordClassic: {
    description: Phrase.RecordClassicDescription,
    type: 'boolean',
    default: false,
  },
  recordClassicPtr: {
    description: Phrase.RecordClassicPtrDescription,
    type: 'boolean',
    default: false,
  },
  recordEra: {
    description: Phrase.RecordEraDescription,
    type: 'boolean',
    default: false,
  },
  recordForever: {
    description: Phrase.RecordForeverDescription,
    type: 'boolean',
    default: false,
  },
  recordRetailPtr: {
    description: Phrase.RecordRetailPtrDescription,
    type: 'boolean',
    default: false,
  },
  recordRaids: {
    description: Phrase.RecordRaidsDescription,
    type: 'boolean',
    default: true,
  },
  recordDungeons: {
    description: Phrase.RecordDungeonsDescription,
    type: 'boolean',
    default: true,
  },
  recordTwoVTwo: {
    description: Phrase.RecordTwoVTwoDescription,
    type: 'boolean',
    default: true,
  },
  recordThreeVThree: {
    description: Phrase.RecordThreeVThreeDescription,
    type: 'boolean',
    default: true,
  },
  recordFiveVFive: {
    description: Phrase.RecordFiveVFiveDescription,
    type: 'boolean',
    default: true,
  },
  recordSkirmish: {
    description: Phrase.RecordSkirmishDescription,
    type: 'boolean',
    default: true,
  },
  recordSoloShuffle: {
    description: Phrase.RecordSoloShuffleDescription,
    type: 'boolean',
    default: true,
  },
  recordBattlegrounds: {
    description: Phrase.RecordBattlegroundsDescription,
    type: 'boolean',
    default: true,
  },
  captureCursor: {
    description: Phrase.CaptureCursorDescription,
    type: 'boolean',
    default: false,
  },
  pipewireRestoreToken: {
    description: Phrase.Unknown, // not exposed in the UI
    type: 'string',
    default: null,
  },
  minKeystoneLevel: {
    description: Phrase.MinKeystoneLevelDescription,
    type: 'integer',
    default: 2,
  },
  recordChallengeModes: {
    description: Phrase.ChallengeModeDescription,
    type: 'boolean',
    default: true,
  },
  minRaidDifficulty: {
    description: Phrase.MinRaidDifficultyDescription,
    type: 'string',
    default: 'LFR',
  },
  minimizeOnQuit: {
    description: Phrase.MinimizeOnQuitDescription,
    type: 'boolean',
    default: true,
  },
  minimizeToTray: {
    description: Phrase.MinimizeToTrayDescription,
    type: 'boolean',
    default: true,
  },
  chatOverlayEnabled: {
    description: Phrase.ChatOverlayEnabledDescription,
    type: 'boolean',
    default: false,
  },
  chatOverlayOwnImage: {
    description: Phrase.ChatOverlayOwnImageDescription,
    type: 'boolean',
    default: false,
  },
  chatOverlayOwnImagePath: {
    description: Phrase.ChatOverlayOwnImagePathDescription,
    type: 'string',
    default: '',
  },
  chatOverlayScale: {
    description: Phrase.ChatOverlayScaleDescription,
    type: 'integer',
    default: 1,
  },
  chatOverlayXPosition: {
    description: Phrase.ChatOverlayXPositionDescription,
    type: 'integer',
    default: 0,
  },
  chatOverlayYPosition: {
    description: Phrase.ChatOverlayYPositionDescription,
    type: 'integer',
    default: 0,
  },
  chatOverlayCropX: {
    description: Phrase.ChatOverlayWidthDescription,
    type: 'integer',
    default: 0,
  },
  chatOverlayCropY: {
    description: Phrase.ChatOverlayHeightDescription,
    type: 'integer',
    default: 0,
  },
  deathMarkers: {
    description: Phrase.DeathMarkersDescription,
    type: 'integer',
    default: 1,
  },
  encounterMarkers: {
    description: Phrase.EncounterMarkersDescription,
    type: 'integer',
    default: true,
  },
  roundMarkers: {
    description: Phrase.RoundMarkersDescription,
    type: 'boolean',
    default: true,
  },
  pushToTalk: {
    description: Phrase.PushToTalkDescription,
    type: 'boolean',
    default: false,
  },
  pushToTalkKey: {
    description: Phrase.PushToTalkKeyDescription,
    type: 'integer',
    default: -1,
  },
  pushToTalkMouseButton: {
    description: Phrase.PushToTalkMouseButtonDescription,
    type: 'integer',
    default: -1,
  },
  pushToTalkModifiers: {
    description: Phrase.PushToTalkModifiersDescription,
    type: 'string',
    default: '',
  },
  pushToTalkReleaseDelay: {
    description: Phrase.PushToTalkReleaseDelayDescription,
    type: 'integer',
    default: 0,
    minimum: 0,
    maximum: 2000,
  },
  obsAudioSuppression: {
    description: Phrase.ObsAudioSuppressionDescription,
    type: 'boolean',
    default: true,
  },
  raidOverrun: {
    description: Phrase.RaidOverrunDescription,
    type: 'integer',
    default: 15,
    minimum: 0,
    maximum: 60,
  },
  dungeonOverrun: {
    description: Phrase.DungeonOverrunDescription,
    type: 'integer',
    default: 5,
    minimum: 0,
    maximum: 60,
  },
  cloudStorage: {
    description: Phrase.CloudStorageDescription,
    type: 'boolean',
    default: false,
  },
  cloudUpload: {
    description: Phrase.CloudUploadDescription,
    type: 'boolean',
    default: false,
  },
  cloudUploadRetail: {
    description: Phrase.CloudUploadRetailDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadClassic: {
    description: Phrase.CloudUploadClassicDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadForever: {
    description: Phrase.CloudUploadForeverDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadRateLimit: {
    description: Phrase.CloudUploadRateLimitDescription,
    type: 'boolean',
    default: false,
  },
  cloudUploadRateLimitMbps: {
    description: Phrase.CloudUploadRateLimitMbpsDescription,
    type: 'integer',
    default: 100,
  },
  cloudAccountName: {
    description: Phrase.CloudAccountNameDescription,
    type: 'string',
    default: '',
  },
  cloudAccountPassword: {
    description: Phrase.CloudAccountPasswordDescription,
    type: 'string',
    default: '',
  },
  cloudGuildName: {
    description: Phrase.CloudGuildNameDescription,
    type: 'string',
    default: '',
  },
  cloudUpload2v2: {
    description: Phrase.CloudUpload2v2Description,
    type: 'boolean',
    default: true,
  },
  cloudUpload3v3: {
    description: Phrase.CloudUpload3v3Description,
    type: 'boolean',
    default: true,
  },
  cloudUpload5v5: {
    description: Phrase.CloudUpload5v5Description,
    type: 'boolean',
    default: true,
  },
  cloudUploadSkirmish: {
    description: Phrase.CloudUploadSkirmishDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadSoloShuffle: {
    description: Phrase.CloudUploadSoloShuffleDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadDungeons: {
    description: Phrase.CloudUploadDungeonsDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadRaids: {
    description: Phrase.CloudUploadRaidsDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadCalibrationChamber: {
    description: Phrase.CloudUploadCalibrationChamberDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadBattlegrounds: {
    description: Phrase.CloudUploadBattlegroundsDescription,
    type: 'boolean',
    default: true,
  },
  cloudUploadRaidMinDifficulty: {
    description: Phrase.CloudUploadRaidMinDifficultyDescription,
    type: 'string',
    default: 'LFR',
  },
  cloudUploadDungeonMinLevel: {
    description: Phrase.CloudUploadDungeonMinLevelDescription,
    type: 'integer',
    default: 2,
  },
  cloudUploadClips: {
    description: Phrase.CloudUploadClipsDescription,
    type: 'boolean',
    default: true,
  },
  language: {
    description: Phrase.LanguageDescription,
    type: 'string',
    default: 'English',
  },
  hideEmptyCategories: {
    description: Phrase.HideEmptyCategoriesDescription,
    type: 'boolean',
    default: false,
  },
  hardwareAcceleration: {
    description: Phrase.HardwareAccelerationDescription,
    type: 'boolean',
    default: false,
  },
  recordCurrentRaidEncountersOnly: {
    description: Phrase.RecordCurrentRaidsOnlyDescription,
    type: 'boolean',
    default: false,
  },
  recordCalibrationChamber: {
    description: Phrase.RecordCalibrationChamberDescription,
    type: 'boolean',
    default: true,
  },
  uploadCurrentRaidEncountersOnly: {
    description: Phrase.UploadCurrentRaidsOnlyDescription,
    type: 'boolean',
    default: false,
  },
  forceSdr: {
    description: Phrase.ForceSdrDescription,
    type: 'boolean',
    default: false,
  },
  videoSourceScale: {
    description: Phrase.VideoSourceScaleDescription,
    type: 'number',
    default: 1,
  },
  videoSourceXPosition: {
    description: Phrase.VideoSourceXPositionDescription,
    type: 'number',
    default: 0,
  },
  videoSourceYPosition: {
    description: Phrase.VideoSourceYPositionDescription,
    type: 'number',
    default: 0,
  },
  manualRecord: {
    description: Phrase.ManualRecordDescription,
    type: 'boolean',
    default: true,
  },
  manualRecordHotKey: {
    description: Phrase.ManualRecordHotKeyDescription,
    type: 'integer',
    default: -1,
  },
  manualRecordHotKeyModifiers: {
    description: Phrase.ManualRecordHotKeyDescription,
    type: 'string',
    default: '',
  },
  manualRecordSoundAlert: {
    description: Phrase.ManualRecordSoundAlertDescription,
    type: 'boolean',
    default: true,
  },
  saveReplayBufferHotKey: {
    description: Phrase.SaveReplayBufferHotKeyDescription,
    type: 'integer',
    default: -1,
  },
  saveReplayBufferHotKeyModifiers: {
    description: Phrase.SaveReplayBufferHotKeyDescription,
    type: 'string',
    default: '',
  },
  startFromReplayBufferHotKey: {
    description: Phrase.StartFromReplayBufferHotKeyDescription,
    type: 'integer',
    default: -1,
  },
  startFromReplayBufferHotKeyModifiers: {
    description: Phrase.StartFromReplayBufferHotKeyDescription,
    type: 'string',
    default: '',
  },
  customReplayBuffer: {
    description: Phrase.CustomReplayBufferDescription,
    type: 'boolean',
    default: false,
  },
  customReplayBufferLength: {
    description: Phrase.ReplayBufferSecondsDescription,
    type: 'integer',
    default: 60,
    minimum: 60,
    maximum: 1200,
  },
  manualRecordUpload: {
    description: Phrase.ManualRecordUploadDescription,
    type: 'boolean',
    default: true,
  },
  firstTimeSetup: {
    description: Phrase.FirstTimeSetupDescription,
    type: 'boolean',
    default: true,
  },
  chatUserNameAgreed: {
    description: Phrase.Unknown, // Not actually exposed.
    type: 'string',
    default: '',
  },
  validateLogPaths: {
    description: Phrase.ValidateLogPathsDescription,
    type: 'boolean',
    default: true,
  },
  hevcTranscodeEnabled: {
    description: Phrase.HevcTranscodeEnabledDescription,
    type: 'boolean',
    default: true,
  },
  hevcTranscodeCacheSizeGb: {
    description: Phrase.HevcTranscodeCacheSizeGbDescription,
    type: 'integer',
    default: 10,
    minimum: 1,
  },
  validateNtfs: {
    description: Phrase.ValidateNtfsDescription,
    type: 'boolean',
    default: true,
  },
  characterUploadFilters: {
    description: Phrase.Unknown, // Not actually exposed.
    type: 'array',
    default: [],
  },
  showAllGamesLogPathSettings: {
    description: Phrase.ShowAllGamesLogPathSettingsDescription,
    type: 'boolean',
    default: false,
  },
  latestSeasonName: {
    description: Phrase.Unknown, // Not actually exposed.
    type: 'string',
    default: '', // Set on startup.
  },
};
