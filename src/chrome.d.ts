declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      tab?: {
        id?: number;
        index?: number;
        windowId?: number;
      };
      frameId?: number;
    }

    const onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
    };

    function sendMessage<T = unknown>(message: unknown): Promise<T>;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
    }

    interface CreateProperties {
      url?: string;
      active?: boolean;
      index?: number;
      openerTabId?: number;
      windowId?: number;
    }

    interface QueryInfo {
      active?: boolean;
      currentWindow?: boolean;
      lastFocusedWindow?: boolean;
    }

    function create(createProperties: CreateProperties): Promise<{ id?: number }>;
    function query(queryInfo: QueryInfo): Promise<Tab[]>;
    function remove(tabIds: number | number[]): Promise<void>;
  }

  namespace storage {
    interface StorageChange {
      oldValue?: unknown;
      newValue?: unknown;
    }

    const local: {
      get(keys?: string | string[] | Record<string, unknown> | null): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };

    const onChanged: {
      addListener(
        callback: (changes: Record<string, StorageChange>, areaName: string) => void,
      ): void;
      removeListener(
        callback: (changes: Record<string, StorageChange>, areaName: string) => void,
      ): void;
    };
  }
}
