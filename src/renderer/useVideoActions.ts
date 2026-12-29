import {
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query';
import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { RendererVideo, VideoAction } from 'main/types';
import { Dispatch, SetStateAction } from 'react';
import { toast } from './components/Toast/useToast';

type VideoActionVariables = {
  action: VideoAction;
  targets: RendererVideo[];
  notify: () => boolean;
};

type VideoActionOptions = {
  // Whether to report a failure with a toast, checked once the action has
  // finished. Dialogs report failures themselves while they are open.
  notify?: boolean | (() => boolean);
};

const mutationKey = ['video-action'];

const failedPhrases: Record<VideoAction['type'], Phrase> = {
  protect: Phrase.VideoLockFailed,
  tag: Phrase.VideoTagFailed,
  delete: Phrase.VideoDeleteFailed,
};

/**
 * Get the phrase reporting that an action failed for some of its targets.
 */
export const getVideoActionFailedPhrase = (type: VideoAction['type']) =>
  failedPhrases[type];

/**
 * Get a function to check if any of the targets have an action in progress,
 * optionally only considering a specific type of action.
 */
export const useIsVideoActionPending = () => {
  const pending = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: (mutation) => mutation.state.variables as VideoActionVariables,
  });

  return (targets: RendererVideo[], type?: VideoAction['type']) =>
    pending
      .filter(({ action }) => !type || action.type === type)
      .some((item) =>
        item.targets.some((video) =>
          targets.some((target) => target.uniqueId === video.uniqueId),
        ),
      );
};

export default function useVideoActions(
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>,
  language: Language,
) {
  const queryClient = useQueryClient();
  const isPending = useIsVideoActionPending();

  const mutation = useMutation({
    mutationKey,
    networkMode: 'always',
    mutationFn: async ({ action, targets, notify }: VideoActionVariables) => {
      const results = await Promise.allSettled(
        [false, true].map(async (cloud) => {
          const videos = targets.filter((video) => video.cloud === cloud);
          if (videos.length === 0) return [] as string[];

          return window.electron.ipcRenderer.invoke(
            cloud ? 'videoActionCloud' : 'videoActionDisk',
            [action, videos],
          ) as Promise<string[]>;
        }),
      );

      const succeeded = results.flatMap((result) =>
        result.status === 'fulfilled' ? result.value : [],
      );

      // Apply the confirmed result straight away rather than waiting for the
      // server's WebSocket event. Both paths set absolute values, so whichever
      // arrives second is a no-op on the state.
      setVideoState((prev) =>
        prev.flatMap((video) => {
          if (!succeeded.includes(video.uniqueId)) return [video];
          if (action.type === 'delete') return [];
          if (action.type === 'protect') {
            return [
              { ...video, protected: action.value, isProtected: action.value },
            ];
          }
          return [
            { ...video, tag: action.value.trim() ? action.value : undefined },
          ];
        }),
      );

      if (succeeded.length !== targets.length && notify()) {
        toast({
          title: getLocalePhrase(language, failedPhrases[action.type]),
          description: getLocalePhrase(language, Phrase.SeeLogsForDetails),
          variant: 'destructive',
          duration: 5000,
        });
      }

      return succeeded;
    },
  });

  /**
   * Run an action and resolve with the IDs of the targets it succeeded for,
   * or null if it did not run because a target already has one in progress.
   */
  const run = async (
    action: VideoAction,
    targets: RendererVideo[],
    options: VideoActionOptions = {},
  ): Promise<string[] | null> => {
    // Check the cache synchronously as a second click can precede a render.
    const busy = queryClient.isMutating({
      mutationKey,
      predicate: (item) =>
        (item.state.variables as VideoActionVariables).targets.some((video) =>
          targets.some((target) => target.uniqueId === video.uniqueId),
        ),
    });

    if (busy || targets.length === 0) return null;
    const { notify = true } = options;

    return mutation.mutateAsync({
      action,
      targets,
      notify: typeof notify === 'function' ? notify : () => notify,
    });
  };

  return { run, isPending };
}
