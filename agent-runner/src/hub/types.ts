export interface TaskDetail {
  task?: {
    id?: string;
    projectId?: string;
    code?: string;
    title?: string;
    assigneeEmployeeId?: string;
    reviewerEmployeeId?: string;
    columnId?: string;
    done?: boolean;
  };
  columns?: { id?: string; wakeFollowers?: boolean; wakeBotIds?: string[]; isReview?: boolean }[];
  followers?: { employeeId?: string }[];
  comments?: { id?: string; authorName?: string; byBot?: boolean; content?: string }[];
  activities?: { id?: string; actorName?: string; byBot?: boolean }[];
  dependsOn?: TaskRef[];
  blocks?: TaskRef[];
}

export interface ProjectDetail {
  project?: {
    id?: string;
    code?: string;
    canWork?: boolean;
  };
}

export interface TaskRef {
  code?: string;
  done?: boolean;
  ready?: boolean;
}

export interface ChatSummary {
  conversation?: string;
  type?: string;
  unread?: number;
  mentionedUnread?: number;
}

export interface MeetingState {
  inMeeting?: boolean;
  sessionId?: string;
  isMyTurn?: boolean;
  isChair?: boolean;
}

export interface ProfileResult {
  employee?: { id?: string; code?: string; fullName?: string };
}

export interface MyTask {
  id?: string;
  projectId?: string;
  code?: string;
  waitingOn?: number;
  awaitingHuman?: boolean;
  projectActive?: boolean;
}
