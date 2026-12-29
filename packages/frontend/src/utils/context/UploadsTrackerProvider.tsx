import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

interface UploadsTracker {
  /** Whether any upload started under the provider is still running. */
  isUploading: boolean;
  /** Counts an upload as running until its promise settles. */
  track: <T>(upload: Promise<T>) => Promise<T>;
}

const UploadsTrackerContext = createContext<UploadsTracker>({
  isUploading: false,
  track: (upload) => upload,
});

/**
 * Knows of every upload running in a form, whichever `useUploader` started it:
 * besides the form's own there are separate ones for the cover and for blocks.
 */
export const UploadsTrackerProvider = ({ children }: PropsWithChildren<{}>) => {
  const [count, setCount] = useState(0);

  const track = useCallback(async <T,>(upload: Promise<T>) => {
    setCount((prev) => prev + 1);

    try {
      return await upload;
    } finally {
      setCount((prev) => prev - 1);
    }
  }, []);

  const value = useMemo(
    () => ({ isUploading: count > 0, track }),
    [count, track],
  );

  return (
    <UploadsTrackerContext.Provider value={value}>
      {children}
    </UploadsTrackerContext.Provider>
  );
};

export const useUploadsTracker = () => useContext(UploadsTrackerContext);
