import React, { Dispatch, SetStateAction } from 'react';
import {
  CombatLoggingStatus,
  AppState,
  RecStatus,
  RendererVideo,
  SettingsTab,
  ActivityStatus,
} from 'main/types';
import { ConfigurationSchema } from 'config/configSchema';
import { getLocalePhrase } from 'localisation/translations';
import GeneralSettings from './GeneralSettings';
import ReplayBufferSettings from './ReplayBufferSettings';
import FlavourSettings from './FlavourSettings';
import PVESettings from './PVESettings';
import PVPSettings from './PVPSettings';
import CloudSettings from './CloudSettings';
import {
  Tabs,
  TabsList,
  TabsContent,
  TabsTrigger,
} from './components/Tabs/Tabs';
import Separator from './components/Separator/Separator';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import LocaleSettings from './LocaleSettings';
import WindowsSettings from './WindowsSettings';
import { Phrase } from 'localisation/phrases';
import ManualSettings from './ManualSettings';

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  combatLoggingStatus: CombatLoggingStatus;
  videoState: RendererVideo[];
  activityStatus: ActivityStatus | null;
}

const CategoryHeading = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-foreground-lighter font-bold">{children}</h2>
);

const SettingsPage: React.FC<IProps> = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    replayBufferSizeMb,
    config,
    setConfig,
    appState,
    setAppState,
    combatLoggingStatus,
    videoState,
    activityStatus,
  } = props;

  return (
    <div className="w-full h-full bg-background-higher pt-[32px] px-4">
      <Tabs
        value={appState.settingsTab}
        onValueChange={(value) =>
          setAppState((prev) => ({
            ...prev,
            settingsTab: value as SettingsTab,
          }))
        }
        className="w-full"
      >
        <TabsList>
          <TabsTrigger value={SettingsTab.APPLICATION}>
            {getLocalePhrase(
              appState.language,
              Phrase.SettingsPageApplicationHeader,
            )}
          </TabsTrigger>
          <TabsTrigger value={SettingsTab.GAME}>
            {getLocalePhrase(appState.language, Phrase.SettingsPageGameHeader)}
          </TabsTrigger>
          <TabsTrigger value={SettingsTab.PRO}>
            {getLocalePhrase(appState.language, Phrase.SettingsPageProHeader)}
          </TabsTrigger>
        </TabsList>
        <ScrollArea
          withScrollIndicators={false}
          className="h-[calc(100svh-48px)] pb-8"
        >
          <TabsContent value={SettingsTab.APPLICATION}>
            <div className="p-4 flex flex-col gap-y-8">
              <div>
                <CategoryHeading>
                  {getLocalePhrase(
                    appState.language,
                    Phrase.GeneralSettingsLabel,
                  )}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <GeneralSettings
                  recorderStatus={recorderStatus}
                  appState={appState}
                />
              </div>
              <div>
                <CategoryHeading>
                  {getLocalePhrase(
                    appState.language,
                    Phrase.ReplayBufferSettingsLabel,
                  )}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <ReplayBufferSettings
                  recorderStatus={recorderStatus}
                  replayBufferSeconds={replayBufferSeconds}
                  replayBufferSizeMb={replayBufferSizeMb}
                  appState={appState}
                />
              </div>
              <div>
                <CategoryHeading>
                  {getLocalePhrase(
                    appState.language,
                    Phrase.ApplicationSettingsLabel,
                  )}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <WindowsSettings
                  appState={appState}
                  config={config}
                  setConfig={setConfig}
                />
              </div>
              <div>
                <CategoryHeading>
                  {getLocalePhrase(
                    appState.language,
                    Phrase.LocaleSettingsLabel,
                  )}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <LocaleSettings
                  config={config}
                  setConfig={setConfig}
                  appState={appState}
                  setAppState={setAppState}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value={SettingsTab.GAME}>
            <div className="p-4 flex flex-col gap-y-8">
              <div>
                <CategoryHeading>
                  {getLocalePhrase(appState.language, Phrase.GameSettingsLabel)}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <FlavourSettings
                  recorderStatus={recorderStatus}
                  config={config}
                  setConfig={setConfig}
                  appState={appState}
                  combatLoggingStatus={combatLoggingStatus}
                />
              </div>
              <div>
                <CategoryHeading>
                  {getLocalePhrase(appState.language, Phrase.PVESettingsLabel)}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <PVESettings appState={appState} />
              </div>
              <div>
                <CategoryHeading>
                  {getLocalePhrase(appState.language, Phrase.PVPSettingsLabel)}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <PVPSettings appState={appState} />
              </div>
              <div>
                <CategoryHeading>
                  {getLocalePhrase(
                    appState.language,
                    Phrase.ManualRecordSettingsLabel,
                  )}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <ManualSettings
                  activityStatus={activityStatus}
                  appState={appState}
                  config={config}
                  setConfig={setConfig}
                />
              </div>
            </div>
          </TabsContent>
          <TabsContent value={SettingsTab.PRO}>
            <div className="p-4 flex flex-col gap-y-8">
              <div>
                <CategoryHeading>
                  {getLocalePhrase(
                    appState.language,
                    Phrase.CloudSettingsLabel,
                  )}
                </CategoryHeading>
                <Separator className="mt-2 mb-4" />
                <CloudSettings
                  appState={appState}
                  config={config}
                  setConfig={setConfig}
                  videoState={videoState}
                />
              </div>
            </div>
          </TabsContent>
        </ScrollArea>
      </Tabs>
    </div>
  );
};

export default SettingsPage;
