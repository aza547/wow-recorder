import { ConfigurationSchema } from 'config/configSchema';
import { AppState } from 'main/types';

import CloudStatus from './CloudStatus';
import { ExpandableProps } from './ExpandableStatusCard';
import StatusCardBackground from './StatusCardBackground';

const logoClass = "bg-[url('../../assets/icon/wifi.png')]";

type CloudStatusCardProps = ExpandableProps & {
  appState: AppState;
  config: ConfigurationSchema;
};

const CloudStatusCard = ({
  appState,
  config,
  open,
  setOpen,
}: CloudStatusCardProps) => {
  return (
    <div className="w-full rounded-md mb-4 flex relative">
      <div
        id="status-card-inner"
        className={
          'w-full rounded-md border border-background-dark-gradient-from relative transition-all'
        }
      >
        <StatusCardBackground logoClass={logoClass} />
        <CloudStatus
          appState={appState}
          config={config}
          open={open}
          setOpen={setOpen}
        />
      </div>
    </div>
  );
};

export default CloudStatusCard;
