export interface Task {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  createdAt: number;
}

export enum FilterStatus {
  All = 'ALL',
  Completed = 'COMPLETED',
  Pending = 'PENDING',
}

export interface TaskDraft {
  title: string;
  description: string;
}