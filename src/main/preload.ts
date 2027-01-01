import {
  contextBridge,
  ipcRenderer,
  IpcRendererEvent,
  webUtils,
} from 'electron';
import { ObsProperty, SceneItemPosition, SourceDimensions } from 'noobs';
import {
  AudioSourceType,
  KillVideoAudio,
  KillVideoSegment,
  RecorderPerformance,
  RendererVideo,
  SceneItem,
} from './types';
import { TChatMessageWithId } from 'types/api';

export type Channels =
  | 'window'
  | 'videoButtonDisk'
  | 'videoButtonCloud'
  | 'videoActionDisk'
  | 'videoActionCloud'
  | 'logPath'
  | 'openURL'
  | 'test'
  | 'getAllDisplays'
  | 'videoPlayerSettings'
  | 'recorder'
  | 'config'
  | 'getEncoders'
  | 'selectPath'
  | 'selectImage'
  | 'selectFile'
  | 'getNextKeyPress'
  | 'clip'
  | 'writeClipboard'
  | 'getShareableLink'
  | 'doAppUpdate'
  | 'volmeter'
  | 'audioSettingsOpen'
  | 'audioSettingsClosed'
  | 'updateSourcePos'
  | 'createAudioSource'
  | 'getAudioSourceProperties'
  | 'deleteAudioSource'
  | 'setAudioSourceDevice'
  | 'setAudioSourceWindow'
  | 'setAudioSourceTracks'
  | 'getDisplayInfo'
  | 'configurePreview'
  | 'showPreview'
  | 'hidePreview'
  | 'disablePreview'
  | 'getSourcePosition'
  | 'setSourcePosition'
  | 'resetSourcePosition'
  | 'setForceMono'
  | 'setAudioSuppression'
  | 'setCaptureCursor'
  | 'reconfigureBase'
  | 'reconfigureVideo'
  | 'reconfigureAudio'
  | 'reconfigureOverlay'
  | 'reconfigureCloud'
  | 'getSensibleEncoderDefault'
  | 'getPlatform'
  | 'refreshCloudGuilds'
  | 'reselectPipewireSource'
  | 'videoPrepareForPlayback'
  | 'videoCancelTranscode'
  | 'hevcTranscodeCancelAll';

contextBridge.exposeInMainWorld('electron', {
  ipcRenderer: {
    sendMessage(channel: Channels, args: unknown[]) {
      ipcRenderer.send(channel, args);
    },

    sendSync(channel: Channels, args: unknown[]) {
      return ipcRenderer.sendSync(channel, args);
    },

    invoke(channel: Channels, args: unknown[]) {
      return ipcRenderer.invoke(channel, args);
    },

    on(channel: Channels, func: (...args: unknown[]) => void) {
      const subscription = (_event: IpcRendererEvent, ...args: unknown[]) =>
        func(...args);
      ipcRenderer.on(channel, subscription);

      return () => ipcRenderer.removeListener(channel, subscription);
    },

    once(channel: Channels, func: (...args: unknown[]) => void) {
      ipcRenderer.once(channel, (_event, ...args) => func(...args));
    },

    removeAllListeners(channel: Channels) {
      ipcRenderer.removeAllListeners(channel);
    },

    getDisplayInfo(): Promise<{
      canvasWidth: number;
      canvasHeight: number;
      previewWidth: number;
      previewHeight: number;
    }> {
      return ipcRenderer.invoke('getDisplayInfo');
    },

    getPerformance(): Promise<RecorderPerformance | null> {
      return ipcRenderer.invoke('getPerformance');
    },

    // This is async as it's useful to wait for the configuration to complete
    // before triggering frontend updates.
    configurePreview(x: number, y: number, width: number, height: number) {
      ipcRenderer.send('configurePreview', x, y, width, height);
    },

    showPreview() {
      ipcRenderer.send('showPreview');
    },

    hidePreview() {
      ipcRenderer.send('hidePreview');
    },

    disablePreview() {
      ipcRenderer.send('disablePreview');
    },

    getSourcePosition(
      src: SceneItem,
    ): Promise<SourceDimensions & SceneItemPosition> {
      return ipcRenderer.invoke('getSourcePosition', src);
    },

    setSourcePosition(
      src: SceneItem,
      target: {
        x: number;
        y: number;
        width: number;
        height: number;
        cropLeft: number;
        cropRight: number;
        cropTop: number;
        cropBottom: number;
      },
    ) {
      ipcRenderer.send('setSourcePosition', src, target);
    },

    resetSourcePosition(src: SceneItem) {
      ipcRenderer.send('resetSourcePosition', src);
    },

    audioSettingsOpen(): Promise<void> {
      return ipcRenderer.invoke('audioSettingsOpen');
    },

    audioSettingsClosed(): Promise<void> {
      return ipcRenderer.invoke('audioSettingsClosed');
    },

    // Also returns the properties.
    createAudioSource(id: string, type: AudioSourceType): Promise<string> {
      return ipcRenderer.invoke('createAudioSource', id, type);
    },

    getAudioSourceProperties(id: string): Promise<ObsProperty[]> {
      return ipcRenderer.invoke('getAudioSourceProperties', id);
    },

    deleteAudioSource(id: string): void {
      ipcRenderer.send('deleteAudioSource', id);
    },

    setAudioSourceDevice(id: string, device: string): void {
      ipcRenderer.send('setAudioSourceDevice', id, device);
    },

    setAudioSourceWindow(id: string, window: string): void {
      ipcRenderer.send('setAudioSourceWindow', id, window);
    },

    setAudioSourceTracks(id: string, tracks: number): void {
      ipcRenderer.send('setAudioSourceTracks', id, tracks);
    },

    setAudioSourceVolume(id: string, volume: number): void {
      ipcRenderer.send('setAudioSourceVolume', id, volume);
    },

    setForceMono(enabled: boolean) {
      ipcRenderer.send('setForceMono', enabled);
    },

    setAudioSuppression(enabled: boolean) {
      ipcRenderer.send('setAudioSuppression', enabled);
    },

    reconfigureBase() {
      ipcRenderer.send('reconfigureBase');
    },

    reconfigureVideo() {
      ipcRenderer.send('reconfigureVideo');
    },

    reconfigureAudio() {
      ipcRenderer.send('reconfigureAudio');
    },

    reconfigureOverlay() {
      ipcRenderer.send('reconfigureOverlay');
    },

    reconfigureCloud() {
      ipcRenderer.send('reconfigureCloud');
    },

    getSensibleEncoderDefault(): Promise<string> {
      return ipcRenderer.invoke('getSensibleEncoderDefault');
    },

    getPlatform(): NodeJS.Platform {
      return ipcRenderer.sendSync('getPlatform', []);
    },

    refreshCloudGuilds() {
      ipcRenderer.send('refreshCloudGuilds');
    },

    reselectPipewireSource() {
      ipcRenderer.send('reselectPipewireSource');
    },

    getOrCreateChatCorrelator(video: RendererVideo): Promise<string> {
      return ipcRenderer.invoke('getOrCreateChatCorrelator', video);
    },

    getChatMessages(correlator: string): Promise<TChatMessageWithId[]> {
      return ipcRenderer.invoke('getChatMessages', correlator);
    },

    postChatMessage(correlator: string, message: string) {
      ipcRenderer.send('postChatMessage', correlator, message);
    },

    deleteChatMessage(id: number) {
      ipcRenderer.send('deleteChatMessage', id);
    },

    toggleManualRecording() {
      ipcRenderer.send('toggleManualRecording');
    },

    saveReplayBuffer() {
      ipcRenderer.send('saveReplayBuffer');
    },

    startManualFromReplayBuffer() {
      ipcRenderer.send('startManualFromReplayBuffer');
    },

    forceStopRecording() {
      ipcRenderer.send('forceStopRecording');
    },

    createKillVideo(
      width: number,
      height: number,
      fps: number,
      sources: KillVideoSegment[],
      audio: KillVideoAudio,
    ) {
      ipcRenderer.send('createKillVideo', width, height, fps, sources, audio);
    },

    getAudioPeaks(videoPath: string): Promise<number[] | null> {
      return ipcRenderer.invoke('getAudioPeaks', videoPath);
    },

    // Files dropped onto the page no longer carry a path property, this is
    // how Electron exposes it now.
    getPathForFile(file: File) {
      return webUtils.getPathForFile(file);
    },

    clipVideo(video: RendererVideo, offset: number, duration: number) {
      ipcRenderer.send('clip', video, offset, duration);
    },

    getHardwareAcceleration() {
      return ipcRenderer.invoke('getHardwareAcceleration');
    },

    createDiagsBundle(): Promise<string> {
      return ipcRenderer.invoke('createDiagsBundle');
    },

    openSystemExplorer(path: string) {
      ipcRenderer.send('systemExplorer', path);
    },

    setOpenInstantReplayFile(path: string | null) {
      ipcRenderer.send('setOpenInstantReplayFile', path);
    },

    refreshCombatLogStatus() {
      ipcRenderer.send('refreshCombatLogStatus');
    },

    refreshDiskStatus() {
      ipcRenderer.send('refreshDiskStatus');
    },
  },
});
