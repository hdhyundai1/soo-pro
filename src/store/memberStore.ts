import { create } from 'zustand';

export interface Member {
  id: string; // firestore doc id
  name: string;
  phone_number: string;
  total_allowed_lessons: number; // 총 수강권/예약가능 횟수
  hand?: '우타' | '좌타';
  skill_level?: '입문' | '초급' | '중급' | '상급';
  target_goal?: string;
  notes?: string;
  created_at?: number | string;
}

interface MemberState {
  members: Member[];
  setMembers: (members: Member[]) => void;
  removeMember: (id: string, name?: string) => void;
}

export const useMemberStore = create<MemberState>((set) => ({
  members: [],
  setMembers: (members) => set({ members }),
  removeMember: (id, name) => set((state) => ({
    members: state.members.filter(m => m.id !== id && (!name || m.name !== name))
  })),
}));
