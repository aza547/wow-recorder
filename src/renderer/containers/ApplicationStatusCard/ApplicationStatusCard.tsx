import {
  ActivityStatus,
  AppState,
  CombatLoggingStatus,
  ErrorReport,
  MicStatus,
  RecStatus,
  SaveStatus,
} from 'main/types';
import { ConfigurationSchema } from 'config/configSchema';
import { ExpandableProps } from './ExpandableStatusCard';
import Status from './Status';
import StatusCardBackground from './StatusCardBackground';

const logoClass = "bg-[url('../../assets/icon/large-icon.png')]";

type ApplicationStatusCardProps = ExpandableProps & {
  recorderStatus: RecStatus;
  error: string;
  micStatus: MicStatus;
  errorReports: ErrorReport[];
  savingStatus: SaveStatus;
  config: ConfigurationSchema;
  appState: AppState;
  activityStatus: ActivityStatus | null;
  combatLoggingStatus: CombatLoggingStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
};

const ApplicationStatusCard = ({
  recorderStatus,
  error,
  micStatus,
  errorReports,
  savingStatus,
  config,
  appState,
  activityStatus,
  combatLoggingStatus,
  replayBufferSeconds,
  replayBufferSizeMb,
  open,
  setOpen,
}: ApplicationStatusCardProps) => {
  return (
    <div className="w-full rounded-md mb-1 flex relative">
      <div
        id="status-card-inner"
        className="w-full rounded-md border border-background-dark-gradient-from relative"
      >
        <StatusCardBackground logoClass={logoClass} />
        <Status
          status={recorderStatus}
          error={error}
          micStatus={micStatus}
          errorReports={errorReports}
          savingStatus={savingStatus}
          config={config}
          appState={appState}
          activityStatus={activityStatus}
          combatLoggingStatus={combatLoggingStatus}
          replayBufferSeconds={replayBufferSeconds}
          replayBufferSizeMb={replayBufferSizeMb}
          open={open}
          setOpen={setOpen}
        />
      </div>
    </div>
  );
};

export default ApplicationStatusCard;
