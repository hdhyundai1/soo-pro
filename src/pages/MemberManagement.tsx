import React, { useState, useMemo } from 'react';
import { useMemberStore, Member } from '../store/memberStore';
import { useTicketStore } from '../store/ticketStore';
import { useScheduleStore } from '../store/scheduleStore';
import { useFirestore } from '../hooks/useFirestore';
import { Search, Plus, UserCheck, AlertTriangle, CheckCircle, Clock, Edit3, Trash2, Calendar, FileText, Target, Zap, ShieldAlert } from 'lucide-react';
import clsx from 'clsx';
import { safeFormat } from '../utils/safeDate';

export const MemberManagement: React.FC = () => {
  const members = useMemberStore(state => state.members);
  const tickets = useTicketStore(state => state.tickets);
  const { addOrUpdateMember, updateMemberAllowedLessons, deleteMemberFromDB, updateTicket, deleteTicket } = useFirestore();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'urgent' | 'expired' | 'noshow'>('all');
  const [selectedMemberKey, setSelectedMemberKey] = useState<string | null>(null);
  
  // New / Edit Member Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAllowedLessons, setFormAllowedLessons] = useState(10);
  const [formHand, setFormHand] = useState<'우타' | '좌타'>('우타');
  const [formSkillLevel, setFormSkillLevel] = useState<'입문' | '초급' | '중급' | '상급'>('초급');
  const [formTargetGoal, setFormTargetGoal] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Quick edit lessons modal state
  const [quickEditMember, setQuickEditMember] = useState<{ id: string; name: string; phone: string; allowed: number } | null>(null);
  const [quickEditMode, setQuickEditMode] = useState<'renew' | 'correct'>('renew');
  const [additionCount, setAdditionCount] = useState(10);
  const [quickAllowedCount, setQuickAllowedCount] = useState(10);
  const [deletingMember, setDeletingMember] = useState<{ id: string; name: string; phone?: string } | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);

  // Combine Firestore registered members with members found in tickets
  const combinedMembersList = useMemo(() => {
    const memberMap: Record<string, {
      id: string;
      name: string;
      phone_number: string;
      total_allowed_lessons: number;
      hand: '우타' | '좌타';
      skill_level: '입문' | '초급' | '중급' | '상급';
      target_goal: string;
      completed_count: number;
      confirmed_count: number;
      pending_count: number;
      no_show_count: number;
      canceled_count: number;
      notes: string;
      tickets: typeof tickets;
    }> = {};

    // First populate from registered members in store
    members.forEach(m => {
      const nameStr = (m.name || '').trim();
      const phoneStr = (m.phone_number || '').replace(/[^0-9]/g, '');
      const key = `${nameStr}_${phoneStr}`;
      memberMap[key] = {
        id: m.id || key,
        name: m.name || '이름없음',
        phone_number: m.phone_number || '',
        total_allowed_lessons: m.total_allowed_lessons ?? 10,
        hand: m.hand || '우타',
        skill_level: m.skill_level || '초급',
        target_goal: m.target_goal || '',
        completed_count: 0,
        confirmed_count: 0,
        pending_count: 0,
        no_show_count: 0,
        canceled_count: 0,
        notes: m.notes || '',
        tickets: []
      };
    });

    // Process tickets and merge
    tickets.forEach(t => {
      const name = t.member_name || '이름없음';
      const phone = t.phone_number || '';
      const key = `${name.trim()}_${phone.replace(/[^0-9]/g, '')}`;

      if (!memberMap[key]) {
        memberMap[key] = {
          id: key,
          name,
          phone_number: phone,
          total_allowed_lessons: 10, // default 10 lessons
          hand: '우타',
          skill_level: '초급',
          target_goal: '',
          completed_count: 0,
          confirmed_count: 0,
          pending_count: 0,
          no_show_count: 0,
          canceled_count: 0,
          notes: '',
          tickets: []
        };
      }

      const m = memberMap[key];
      m.tickets.push(t);

      if (t.status === '레슨완료') m.completed_count += 1;
      else if (t.status === '예약확정') m.confirmed_count += 1;
      else if (t.status === '예약대기') m.pending_count += 1;
      else if (t.status === '노쇼') m.no_show_count += 1;
      else if (t.status === '예약취소') m.canceled_count += 1;
    });

    return Object.values(memberMap).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
  }, [members, tickets]);

  const filteredMembers = useMemo(() => {
    let list = combinedMembersList;

    // Apply Filter Tab
    if (filterTab === 'urgent') {
      list = list.filter(m => {
        const remaining = m.total_allowed_lessons - m.completed_count;
        return remaining > 0 && remaining <= 3;
      });
    } else if (filterTab === 'expired') {
      list = list.filter(m => (m.total_allowed_lessons - m.completed_count) <= 0);
    } else if (filterTab === 'noshow') {
      list = list.filter(m => m.no_show_count > 0);
    }

    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(m => 
      (m.name || '').toLowerCase().includes(q) || (m.phone_number || '').includes(q)
    );
  }, [combinedMembersList, filterTab, searchQuery]);

  // Overall KPI statistics
  const totalMemberCount = combinedMembersList.length;
  const totalCompletedLessons = combinedMembersList.reduce((acc, curr) => acc + curr.completed_count, 0);
  const totalRemainingLessons = combinedMembersList.reduce((acc, curr) => acc + Math.max(0, curr.total_allowed_lessons - curr.completed_count), 0);
  const urgentCount = combinedMembersList.filter(m => {
    const rem = m.total_allowed_lessons - m.completed_count;
    return rem > 0 && rem <= 3;
  }).length;

  const openAddModal = () => {
    setEditingMember(null);
    setFormName('');
    setFormPhone('');
    setFormAllowedLessons(10);
    setFormHand('우타');
    setFormSkillLevel('초급');
    setFormTargetGoal('');
    setFormNotes('');
    setIsModalOpen(true);
  };

  const openEditModal = (m: typeof combinedMembersList[0]) => {
    setEditingMember({
      id: m.id,
      name: m.name,
      phone_number: m.phone_number,
      total_allowed_lessons: m.total_allowed_lessons,
      hand: m.hand,
      skill_level: m.skill_level,
      target_goal: m.target_goal,
      notes: m.notes
    });
    setFormName(m.name);
    setFormPhone(m.phone_number);
    setFormAllowedLessons(m.total_allowed_lessons);
    setFormHand(m.hand || '우타');
    setFormSkillLevel(m.skill_level || '초급');
    setFormTargetGoal(m.target_goal || '');
    setFormNotes(m.notes || '');
    setIsModalOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert('회원 성함을 입력해 주세요.');
      return;
    }

    const cleanName = formName.trim();
    const cleanPhone = formPhone.trim().replace(/[^0-9]/g, '');
    const key = `${cleanName}_${cleanPhone}`;

    // Check if member with same name & phone exists when adding new
    const existing = !editingMember ? combinedMembersList.find(m => m.id === key || (m.name.trim() === cleanName && m.phone_number.replace(/[^0-9]/g, '') === cleanPhone)) : null;

    let finalAllowed = Number(formAllowedLessons) || 10;

    if (existing) {
      finalAllowed = existing.total_allowed_lessons + finalAllowed;
    }

    await addOrUpdateMember({
      id: editingMember?.id || existing?.id,
      name: cleanName,
      phone_number: formPhone.trim(),
      total_allowed_lessons: finalAllowed,
      hand: formHand,
      skill_level: formSkillLevel,
      target_goal: formTargetGoal,
      notes: formNotes
    });

    setIsModalOpen(false);
  };

  const handleSaveQuickAllowed = async () => {
    if (!quickEditMember) return;
    const finalValue = quickEditMode === 'renew'
      ? quickEditMember.allowed + Math.max(0, Number(additionCount) || 0)
      : Math.max(0, Number(quickAllowedCount) || 0);

    await updateMemberAllowedLessons(quickEditMember.id, finalValue);
    setQuickEditMember(null);
  };

  const selectedMemberData = useMemo(() => {
    if (!selectedMemberKey) return null;
    return combinedMembersList.find(m => m.id === selectedMemberKey) || null;
  }, [selectedMemberKey, combinedMembersList]);

  return (
    <div className="flex flex-col h-full space-y-4 animate-fade-in pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-apple-gray/50 p-4 rounded-2xl border border-apple-border">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-emerald-400" /> 회원 수강권 및 레슨 이력 관리
          </h1>
        </div>

        <button
          onClick={openAddModal}
          className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl text-xs transition-all flex items-center gap-2 shadow-[0_0_15px_rgba(16,185,129,0.3)] shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> 신규 회원 / 수강권 등록
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-white/20 bg-white/10">
          <p className="text-xs sm:text-sm font-bold text-gray-200 uppercase tracking-wider">전체 등록 회원</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-white mt-1">{totalMemberCount}<span className="text-sm text-gray-300 font-bold ml-1">명</span></p>
        </div>

        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-sky-500/40 bg-sky-950/40">
          <p className="text-xs sm:text-sm font-bold text-sky-300 uppercase tracking-wider">총 레슨 완수 건수</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-sky-200 mt-1">{totalCompletedLessons}<span className="text-sm text-sky-300 font-bold ml-1">회</span></p>
        </div>

        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-emerald-500/40 bg-emerald-950/40">
          <p className="text-xs sm:text-sm font-bold text-emerald-300 uppercase tracking-wider">전체 잔여 레슨</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-200 mt-1">{totalRemainingLessons}<span className="text-sm text-emerald-300 font-bold ml-1">회</span></p>
        </div>

        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-amber-500/40 bg-amber-950/40">
          <p className="text-xs sm:text-sm font-bold text-amber-300 uppercase tracking-wider">수강권 재결제 임박</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-200 mt-1">{urgentCount}<span className="text-sm text-amber-300 font-bold ml-1">명</span></p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="glass-panel p-3 rounded-2xl border border-white/20 flex flex-col md:flex-row items-center justify-between gap-3 bg-gray-900/60">
        {/* CRM Filter Tabs */}
        <div className="flex bg-black/60 p-1 rounded-xl border border-white/20 w-full md:w-auto overflow-x-auto gap-1">
          {[
            { id: 'all', label: `전체 (${combinedMembersList.length})` },
            { id: 'urgent', label: `임박 3회이하 (${urgentCount})` },
            { id: 'expired', label: `수강권 만료` },
            { id: 'noshow', label: `노쇼 이력` }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id as any)}
              className={clsx(
                "px-3.5 py-2 rounded-lg text-xs sm:text-sm font-extrabold transition-all whitespace-nowrap",
                filterTab === tab.id ? "bg-emerald-500 text-black shadow-md" : "text-gray-200 hover:bg-white/10 hover:text-white"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-300" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="회원 성함 / 연락처 검색..."
            className="w-full pl-10 pr-4 py-2 bg-black/80 border border-gray-600 rounded-xl text-sm font-medium text-white placeholder-gray-300 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 transition-all"
          />
        </div>
      </div>

      {/* Members List Container */}
      <div className="glass-panel rounded-2xl border border-white/20 overflow-hidden flex-1 flex flex-col min-h-[320px] bg-gray-900/40">
        
        {/* MOBILE VIEW: High-Contrast Card List (Visible on Mobile screens) */}
        <div className="block md:hidden p-3 space-y-3 overflow-y-auto max-h-[600px] custom-scrollbar">
          {filteredMembers.length === 0 ? (
            <div className="p-8 text-center text-gray-300 text-sm font-bold bg-black/30 rounded-2xl border border-white/10">
              조건에 해당하는 회원 데이터가 없습니다.
            </div>
          ) : (
            filteredMembers.map((member, idx) => {
              const remaining = member.total_allowed_lessons - member.completed_count;
              return (
                <div key={member.id ? `mob_${member.id}_${idx}` : `mob_${idx}`} className="p-4 bg-gray-800/90 border border-gray-600/60 rounded-2xl space-y-3 shadow-lg">
                  {/* Top Row: Name, Hand & Skill */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-extrabold text-white">{member.name}</span>
                      <span className="text-xs px-2 py-0.5 font-bold rounded bg-emerald-950 border border-emerald-400 text-emerald-300">
                        {member.hand || '우타'} · {member.skill_level || '초급'}
                      </span>
                    </div>
                    <span className="text-sm font-mono font-bold text-gray-200">
                      {member.phone_number || '연락처 미입력'}
                    </span>
                  </div>

                  {/* 4 Stat Boxes Grid */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="bg-black/60 p-2 rounded-xl border border-white/10">
                      <p className="text-[10px] font-extrabold text-gray-300 uppercase">총 수강권</p>
                      <p className="text-base font-extrabold text-white mt-0.5">{member.total_allowed_lessons}회</p>
                    </div>

                    <div className="bg-sky-950/60 p-2 rounded-xl border border-sky-500/40">
                      <p className="text-[10px] font-extrabold text-sky-300 uppercase">완료</p>
                      <p className="text-base font-extrabold text-sky-200 mt-0.5">{member.completed_count}회</p>
                    </div>

                    <div className={clsx(
                      "p-2 rounded-xl border font-bold",
                      remaining > 3 ? "bg-emerald-950/90 border-emerald-400/80 text-emerald-200" :
                      remaining > 0 ? "bg-amber-950/90 border-amber-400/80 text-amber-200" :
                      "bg-rose-950/90 border-rose-400/80 text-rose-200"
                    )}>
                      <p className="text-[10px] font-extrabold uppercase opacity-90">잔여 레슨</p>
                      <p className="text-base font-extrabold mt-0.5">{remaining}회</p>
                    </div>

                    <div className="bg-purple-950/60 p-2 rounded-xl border border-purple-500/40">
                      <p className="text-[10px] font-extrabold text-purple-300 uppercase">노쇼</p>
                      <p className="text-base font-extrabold text-purple-200 mt-0.5">{member.no_show_count}회</p>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => setSelectedMemberKey(member.id)}
                      className="flex-1 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold rounded-xl transition-all shadow"
                    >
                      상세 이력
                    </button>
                    <button
                      onClick={() => {
                        setQuickEditMember({
                          id: member.id,
                          name: member.name,
                          phone: member.phone_number,
                          allowed: member.total_allowed_lessons
                        });
                        setQuickAllowedCount(member.total_allowed_lessons);
                      }}
                      className="flex-1 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-extrabold rounded-xl transition-all shadow"
                    >
                      수강권 충전
                    </button>
                    <button
                      onClick={() => openEditModal(member)}
                      className="p-2 bg-gray-700 hover:bg-gray-600 text-white rounded-xl transition-colors border border-gray-500/40"
                      title="회원 정보 수정"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingMember({ id: member.id, name: member.name, phone: member.phone_number })}
                      className="p-2 bg-rose-950 hover:bg-rose-900 text-rose-200 border border-rose-500/40 rounded-xl transition-colors"
                      title="회원 삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* DESKTOP / TABLET VIEW: Compact Horizontal High-Contrast Table */}
        <div className="hidden md:block overflow-x-auto custom-scrollbar flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-800/90 border-b border-gray-600 text-xs font-extrabold text-gray-200 uppercase tracking-wider whitespace-nowrap">
                <th className="py-3 px-3 min-w-[180px]">회원 성함 / 연락처</th>
                <th className="py-3 px-2 text-center w-[100px]">총 수강권</th>
                <th className="py-3 px-2 text-center text-sky-300 w-[70px]">완료</th>
                <th className="py-3 px-2 text-center text-emerald-300 w-[100px]">잔여 레슨</th>
                <th className="py-3 px-2 text-center text-rose-300 w-[65px]">노쇼</th>
                <th className="py-3 px-3 text-right w-[140px]">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/60 whitespace-nowrap">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-gray-300 font-bold text-sm">
                    조건에 해당하는 회원 데이터가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member, idx) => {
                  const remaining = member.total_allowed_lessons - member.completed_count;
                  return (
                    <tr key={member.id ? `${member.id}_${idx}` : `mem_${idx}`} className="hover:bg-white/10 transition-colors">
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-white">{member.name}</span>
                          <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-bold">
                            {member.hand || '우타'}
                          </span>
                          <span className="text-xs text-gray-200 font-mono font-bold ml-1">
                            {member.phone_number || '연락처 미입력'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <div className="inline-flex items-center gap-1 px-2 py-1 bg-black/60 border border-white/20 rounded-lg font-extrabold text-white text-xs sm:text-sm">
                          <span>{member.total_allowed_lessons}회</span>
                          <button
                            onClick={() => {
                              setQuickEditMember({
                                id: member.id,
                                name: member.name,
                                phone: member.phone_number,
                                allowed: member.total_allowed_lessons
                              });
                              setQuickAllowedCount(member.total_allowed_lessons);
                            }}
                            className="p-1 hover:bg-emerald-500/20 rounded text-emerald-400 transition-colors"
                            title="수강권 횟수 변경/충전"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-sky-300 text-sm">
                        {member.completed_count}회
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className={clsx(
                          "px-2.5 py-1 rounded-full text-xs font-extrabold border inline-block shadow-sm",
                          remaining > 3 ? "bg-emerald-950/90 text-emerald-200 border-emerald-400" :
                          remaining > 0 ? "bg-amber-950/90 text-amber-200 border-amber-400" :
                          "bg-rose-950/90 text-rose-200 border-rose-400"
                        )}>
                          {remaining}회
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        {member.no_show_count > 0 ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-purple-950 text-purple-200 border border-purple-400 font-extrabold text-xs">
                            {member.no_show_count}회
                          </span>
                        ) : (
                          <span className="text-gray-400 font-bold text-xs">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSelectedMemberKey(member.id)}
                            className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-extrabold transition-all shadow"
                          >
                            상세
                          </button>
                          <button
                            onClick={() => openEditModal(member)}
                            className="p-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors border border-gray-500/40"
                            title="회원 정보 수정"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingMember({ id: member.id, name: member.name, phone: member.phone_number });
                              setDeleteStep(1);
                            }}
                            className="p-1.5 bg-rose-950 hover:bg-rose-900 text-rose-200 border border-rose-500/40 rounded-lg transition-colors"
                            title="회원 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info bar */}
        <div className="px-4 py-2.5 border-t border-white/20 text-xs font-bold text-gray-200 flex items-center justify-between bg-black/40">
          <span>조회 회원 {filteredMembers.length}명 / 전체 {combinedMembersList.length}명</span>
          <span>골프 아카데미 수강권 & 레슨 CRM</span>
        </div>
      </div>

      {/* Quick Allowed Lessons Edit Modal */}
      {quickEditMember && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-600 rounded-3xl p-6 w-full max-w-md space-y-4 animate-scale-up shadow-2xl">
            <div>
              <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                <strong className="text-emerald-400">{quickEditMember.name}</strong> 회원의 수강권 관리
              </h3>
              <p className="text-xs text-gray-300 font-medium mt-0.5">
                현재 등록 수강권: <strong className="text-white font-bold">{quickEditMember.allowed}회</strong>
              </p>
            </div>

            {/* Mode Selection Tabs */}
            <div className="grid grid-cols-2 gap-2 bg-black/60 p-1.5 rounded-2xl border border-gray-700">
              <button
                type="button"
                onClick={() => setQuickEditMode('renew')}
                className={clsx(
                  "py-2 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1",
                  quickEditMode === 'renew'
                    ? "bg-emerald-500 text-black shadow-md"
                    : "text-gray-300 hover:text-white hover:bg-white/5"
                )}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>2차/추가 수강권 충전</span>
              </button>
              <button
                type="button"
                onClick={() => setQuickEditMode('correct')}
                className={clsx(
                  "py-2 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1",
                  quickEditMode === 'correct'
                    ? "bg-sky-500 text-white shadow-md"
                    : "text-gray-300 hover:text-white hover:bg-white/5"
                )}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>오입력 수치 정정</span>
              </button>
            </div>

            {/* Mode 1: Renewal / Additional Pass */}
            {quickEditMode === 'renew' ? (
              <div className="space-y-3.5 bg-gray-800/80 p-4 rounded-2xl border border-gray-700 text-xs">
                <div>
                  <p className="font-extrabold text-emerald-300 text-sm mb-1">⚡ 추가 수강권 등록 (연장)</p>
                  <p className="text-gray-300 font-medium">1차 수강권 소진 후 2차/3차 신규 수강권을 추가 충전합니다.</p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdditionCount(10)}
                    className={clsx(
                      "py-2.5 rounded-xl font-extrabold border transition-all text-xs",
                      additionCount === 10 ? "bg-emerald-500 text-black border-emerald-400" : "bg-black/60 text-gray-200 border-gray-600 hover:bg-gray-700"
                    )}
                  >
                    +10회 추가
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdditionCount(20)}
                    className={clsx(
                      "py-2.5 rounded-xl font-extrabold border transition-all text-xs",
                      additionCount === 20 ? "bg-emerald-500 text-black border-emerald-400" : "bg-black/60 text-gray-200 border-gray-600 hover:bg-gray-700"
                    )}
                  >
                    +20회 추가
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdditionCount(30)}
                    className={clsx(
                      "py-2.5 rounded-xl font-extrabold border transition-all text-xs",
                      additionCount === 30 ? "bg-emerald-500 text-black border-emerald-400" : "bg-black/60 text-gray-200 border-gray-600 hover:bg-gray-700"
                    )}
                  >
                    +30회 추가
                  </button>
                </div>

                <div>
                  <label className="block text-gray-200 font-bold mb-1">직접 추가할 횟수 (회)</label>
                  <input
                    type="number"
                    min="1"
                    value={additionCount}
                    onChange={e => setAdditionCount(parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2 bg-black/80 border border-gray-500 rounded-xl text-white font-extrabold text-base focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div className="p-3 bg-black/60 rounded-xl border border-emerald-500/30 text-emerald-200 font-bold flex justify-between items-center text-sm">
                  <span>최종 총 수강권:</span>
                  <span className="font-extrabold text-base text-emerald-400 font-mono">
                    {quickEditMember.allowed}회 ➔ {quickEditMember.allowed + Math.max(0, Number(additionCount) || 0)}회
                  </span>
                </div>
              </div>
            ) : (
              /* Mode 2: Typo Correction */
              <div className="space-y-3.5 bg-gray-800/80 p-4 rounded-2xl border border-gray-700 text-xs">
                <div>
                  <p className="font-extrabold text-sky-300 text-sm mb-1">✏️ 실수 오입력 정정</p>
                  <p className="text-gray-300 font-medium">최초 입력 시 오입력된 총 수강권 수치를 똑바로 정정합니다.</p>
                </div>

                <div>
                  <label className="block text-gray-200 font-bold mb-1">정정할 총 수강권 횟수 (회)</label>
                  <input
                    type="number"
                    min="1"
                    value={quickAllowedCount}
                    onChange={e => setQuickAllowedCount(parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2 bg-black/80 border border-gray-500 rounded-xl text-white font-extrabold text-base focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div className="p-3 bg-black/60 rounded-xl border border-sky-500/30 text-sky-200 font-bold flex justify-between items-center text-sm">
                  <span>정정 후 총 수강권:</span>
                  <span className="font-extrabold text-base text-sky-300 font-mono">
                    {quickEditMember.allowed}회 ➔ {Math.max(0, Number(quickAllowedCount) || 0)}회
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-700">
              <button
                type="button"
                onClick={() => setQuickEditMember(null)}
                className="px-5 py-2.5 bg-gray-700 hover:bg-gray-600 text-white text-xs sm:text-sm font-bold rounded-xl transition-all"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveQuickAllowed}
                className={clsx(
                  "px-5 py-2.5 text-black text-xs sm:text-sm font-extrabold rounded-xl transition-all shadow-lg",
                  quickEditMode === 'renew' ? "bg-emerald-500 hover:bg-emerald-400" : "bg-sky-400 hover:bg-sky-300 text-black"
                )}
              >
                {quickEditMode === 'renew' ? '추가 충전 저장' : '오입력 정정 저장'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Member Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleSaveMember} className="bg-gray-900 border border-gray-600 rounded-3xl p-6 w-full max-w-md space-y-4 animate-scale-up shadow-2xl">
            <h3 className="text-xl font-extrabold text-white pb-2 border-b border-gray-700">
              {editingMember ? '회원 정보 & 수강권 수정' : '신규 회원 및 수강권 등록'}
            </h3>

            <div className="space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-100 font-extrabold mb-1">회원 성함 *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    placeholder="예: 홍길동"
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-gray-100 font-extrabold mb-1">연락처 *</label>
                  <input
                    type="text"
                    required
                    value={formPhone}
                    onChange={e => setFormPhone(e.target.value)}
                    placeholder="010-1234-5678"
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-100 font-extrabold mb-1">주사용 타석</label>
                  <select
                    value={formHand}
                    onChange={e => setFormHand(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-400"
                  >
                    <option value="우타" className="bg-gray-900 text-white">우타 (Right)</option>
                    <option value="좌타" className="bg-gray-900 text-white">좌타 (Left)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-100 font-extrabold mb-1">골프 구력/수준</label>
                  <select
                    value={formSkillLevel}
                    onChange={e => setFormSkillLevel(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-400"
                  >
                    <option value="입문" className="bg-gray-900 text-white">입문 (Golf Beginner)</option>
                    <option value="초급" className="bg-gray-900 text-white">초급 (100타+)</option>
                    <option value="중급" className="bg-gray-900 text-white">중급 (90타 전후)</option>
                    <option value="상급" className="bg-gray-900 text-white">상급 (80타 싱글)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-100 font-extrabold mb-1">수강권 부여 횟수 *</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    required
                    value={formAllowedLessons}
                    onChange={e => setFormAllowedLessons(parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-extrabold text-base focus:outline-none focus:border-emerald-400"
                  />
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFormAllowedLessons(10)}
                      className="px-3 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl text-xs"
                    >
                      10회
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormAllowedLessons(20)}
                      className="px-3 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl text-xs"
                    >
                      20회
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-gray-100 font-extrabold mb-1">레슨 목표</label>
                <input
                  type="text"
                  value={formTargetGoal}
                  onChange={e => setFormTargetGoal(e.target.value)}
                  placeholder="예: 드라이버 비거리 증대, 어프로치 슬라이스 방지"
                  className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-medium focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-gray-100 font-extrabold mb-1">특이사항 메모</label>
                <textarea
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  placeholder="보유 클럽 브랜드, 피팅 스펙, 기타 특이사항..."
                  className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-medium focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-700">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-5 py-2.5 bg-gray-700 hover:bg-gray-600 text-white text-xs sm:text-sm font-bold rounded-xl transition-all"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs sm:text-sm font-extrabold rounded-xl transition-all shadow-lg"
              >
                저장하기
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Member Detailed Lesson History Modal */}
      {selectedMemberData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-600 rounded-3xl p-6 w-full max-w-lg max-h-[85vh] flex flex-col space-y-4 animate-scale-up shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-gray-700">
              <div>
                <h3 className="text-xl font-extrabold text-white flex items-center gap-2">
                  {selectedMemberData.name} 회원의 레슨 내역
                </h3>
                <p className="text-sm font-bold text-gray-300 mt-0.5">{selectedMemberData.phone_number} | {selectedMemberData.hand} | {selectedMemberData.skill_level}</p>
              </div>
              <button
                onClick={() => setSelectedMemberKey(null)}
                className="p-2 hover:bg-white/10 rounded-xl text-gray-300 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {/* Summary badges */}
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2 bg-black/60 p-3.5 rounded-2xl border border-gray-700 text-center text-xs">
                <div>
                  <p className="text-gray-300 font-bold">총 수강권</p>
                  <p className="text-lg font-extrabold text-white mt-0.5">{selectedMemberData.total_allowed_lessons}회</p>
                </div>
                <div>
                  <p className="text-sky-300 font-bold">완료 레슨</p>
                  <p className="text-lg font-extrabold text-sky-200 mt-0.5">{selectedMemberData.completed_count}회</p>
                </div>
                <div>
                  <p className="text-emerald-300 font-bold">잔여 레슨</p>
                  <p className="text-lg font-extrabold text-emerald-200 mt-0.5">
                    {selectedMemberData.total_allowed_lessons - selectedMemberData.completed_count}회
                  </p>
                </div>
                <div>
                  <p className="text-purple-300 font-bold">노쇼 건수</p>
                  <p className="text-lg font-extrabold text-purple-200 mt-0.5">{selectedMemberData.no_show_count}회</p>
                </div>
              </div>

              {/* Quick Pass Extension Action */}
              <div className="flex items-center justify-between p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-2xl text-xs sm:text-sm">
                <span className="text-emerald-200 font-extrabold flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-emerald-400" /> 수강권 연장/재등록:
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      const newTotal = selectedMemberData.total_allowed_lessons + 10;
                      await updateMemberAllowedLessons(selectedMemberData.id, newTotal);
                      alert(`수강권이 10회 연장되어 총 ${newTotal}회가 되었습니다.`);
                    }}
                    className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs sm:text-sm rounded-xl transition-all shadow"
                  >
                    +10회 연장
                  </button>
                  <button
                    onClick={async () => {
                      const newTotal = selectedMemberData.total_allowed_lessons + 20;
                      await updateMemberAllowedLessons(selectedMemberData.id, newTotal);
                      alert(`수강권이 20회 연장되어 총 ${newTotal}회가 되었습니다.`);
                    }}
                    className="px-3 py-1.5 bg-teal-400 hover:bg-teal-300 text-black font-extrabold text-xs sm:text-sm rounded-xl transition-all shadow"
                  >
                    +20회 연장
                  </button>
                </div>
              </div>
            </div>

            {/* Lesson Tickets List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
              <h4 className="text-sm font-extrabold text-gray-200 mb-2">상세 레슨 이력 ({selectedMemberData.tickets.length}건)</h4>
              {selectedMemberData.tickets.length === 0 ? (
                <div className="p-8 text-center text-gray-300 font-bold text-sm bg-black/30 rounded-2xl border border-gray-700">
                  등록된 레슨 예약 이력이 없습니다.
                </div>
              ) : (
                selectedMemberData.tickets.map((t, idx) => (
                  <div key={t.id ? `${t.id}_${idx}` : `t_${idx}`} className="p-3.5 bg-gray-800/80 border border-gray-600 rounded-2xl space-y-2 text-xs sm:text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-white font-extrabold">
                        {t.reservation_time ? safeFormat(t.reservation_time, 'yyyy.MM.dd(EEE) HH:mm') : '일시 미지정'}
                      </span>
                      <span className={clsx("px-2.5 py-1 rounded-full text-xs font-extrabold border", {
                        'bg-amber-950 text-amber-200 border-amber-400': t.status === '예약대기',
                        'bg-emerald-950 text-emerald-200 border-emerald-400': t.status === '예약확정',
                        'bg-sky-950 text-sky-200 border-sky-400': t.status === '레슨완료',
                        'bg-purple-950 text-purple-200 border-purple-400': t.status === '노쇼',
                        'bg-rose-950 text-rose-200 border-rose-400': t.status === '예약취소'
                      })}>
                        {t.status === '예약대기' ? '접수대기' : t.status === '예약확정' ? '접수확정' : t.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-gray-200 font-medium text-xs sm:text-sm">
                      <span>담당 프로: <strong className="text-white font-bold">{(t as any).counselor_name || (t as any).instructor_name || '담당 프로'}</strong></span>
                      <span>과목: <strong className="text-emerald-300 font-bold">{t.category || '일반 레슨'}</strong></span>
                    </div>

                    {t.coaching_notes && (
                      <div className="mt-1 p-2 bg-emerald-950/80 border border-emerald-500/40 rounded-xl text-emerald-200 font-semibold text-xs">
                        📝 코칭메모: {t.coaching_notes}
                      </div>
                    )}

                    {/* Lesson Actions inside Modal */}
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/5">
                      {t.status !== '레슨완료' && t.id && (
                        <button
                          onClick={async () => {
                            useTicketStore.getState().updateTicketStatus(t.id!, '레슨완료');
                            await updateTicket(t.id!, { status: '레슨완료' });
                          }}
                          className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold rounded-lg text-xs transition-all shadow"
                        >
                          ✓ 완수 처리
                        </button>
                      )}
                      {t.id && (
                        <button
                          onClick={async () => {
                            if (window.confirm('해당 레슨 이력을 삭제하시겠습니까?')) {
                              await deleteTicket(t.id!);
                            }
                          }}
                          className="px-2.5 py-1 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-500/40 rounded-lg text-xs font-bold transition-all"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-gray-700 text-right">
              <button
                onClick={() => setSelectedMemberKey(null)}
                className="px-5 py-2.5 bg-gray-700 hover:bg-gray-600 text-white rounded-xl text-xs sm:text-sm font-bold"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Confirmation Member Delete Modal */}
      {deletingMember && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/85 backdrop-blur-md flex items-center justify-center z-[110] p-4">
          <div className="glass-panel w-full max-w-md p-6 flex flex-col items-center text-center border border-rose-500/40 rounded-3xl shadow-2xl animate-scale-up">
            
            {deleteStep === 1 ? (
              /* STEP 1: First Warning */
              <>
                <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center mb-4 border border-amber-500/30">
                  <AlertTriangle className="w-6 h-6 animate-pulse" />
                </div>
                
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30 mb-2">
                  1차 확인 경고 (Step 1/2)
                </span>
                
                <h3 className="text-lg font-extrabold text-white mb-2">
                  회원 삭제 1차 확인
                </h3>
                
                <p className="text-xs text-gray-200 mb-5 leading-relaxed font-medium bg-black/40 p-3.5 rounded-2xl border border-white/10 text-left w-full">
                  '<strong className="text-amber-300 font-extrabold">{deletingMember.name}</strong>' 회원을 정말 삭제하시겠습니까?<br/><br/>
                  ⚠️ <strong className="text-white">삭제 시 삭제되는 데이터:</strong><br/>
                  • 해당 회원의 수강권 정보 및 잔여 횟수<br/>
                  • 등록된 레슨 예약 & 캘린더 일정<br/>
                  • 담당 강사별 레슨 완수 실적 데이터
                </p>

                {/* Step 1 Buttons: [Cancel (Left)] | [Proceed Step 2 (Right)] */}
                <div className="flex gap-2.5 w-full">
                  <button 
                    type="button"
                    onClick={() => setDeletingMember(null)}
                    className="flex-1 px-4 py-3 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl transition-all"
                  >
                    취소 (돌아가기)
                  </button>
                  <button 
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="flex-1 px-4 py-3 bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold rounded-xl shadow-lg transition-all flex items-center justify-center gap-1"
                  >
                    <span>1차 확인 (2단계 진행)</span>
                    <span>➔</span>
                  </button>
                </div>
              </>
            ) : (
              /* STEP 2: Final Warning (Swapped button positions for safety!) */
              <>
                <div className="w-12 h-12 rounded-2xl bg-rose-600/30 text-rose-400 flex items-center justify-center mb-4 border border-rose-500/50">
                  <ShieldAlert className="w-7 h-7 animate-bounce" />
                </div>

                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40 mb-2">
                  🚨 2차 최종 경고 (Step 2/2)
                </span>

                <h3 className="text-lg font-extrabold text-rose-300 mb-2">
                  최종 영구 삭제 복구 불가 안내
                </h3>

                <p className="text-xs text-rose-200/90 mb-5 leading-relaxed font-bold bg-rose-950/60 p-3.5 rounded-2xl border border-rose-500/40 text-left w-full">
                  🔥 <strong className="text-rose-100">마지막 확인입니다!</strong><br/>
                  '<strong className="text-white underline">{deletingMember.name}</strong>' 회원의 모든 레슨 완수 실적과 수강권 이력이 전 시스템에서 <span className="text-rose-400 underline">즉시 영구 삭제</span>됩니다.<br/><br/>
                  이 작업은 절대로 취소하거나 복구할 수 없습니다.
                </p>

                {/* Step 2 Buttons: SWAPPED POSITION FOR SAFETY! [Confirm Delete (LEFT)] | [Cancel (RIGHT)] */}
                <div className="flex gap-2.5 w-full">
                  <button 
                    type="button"
                    onClick={async () => {
                      const targetId = deletingMember.id;
                      const targetName = deletingMember.name;
                      const targetPhone = deletingMember.phone;
                      setDeletingMember(null);

                      // Immediately update all Zustand local stores
                      useMemberStore.getState().removeMember(targetId, targetName);
                      if (targetName) {
                        const ticketsToRemove = useTicketStore.getState().tickets.filter(t => (t.member_name || '').trim() === targetName.trim());
                        ticketsToRemove.forEach(t => {
                          if (t.id) {
                            useScheduleStore.getState().removeEvent(t.id);
                          }
                        });
                        useTicketStore.getState().setTickets(
                          useTicketStore.getState().tickets.filter(t => (t.member_name || '').trim() !== targetName.trim())
                        );
                      }
                      if (targetId) {
                        useScheduleStore.getState().removeEvent(targetId);
                      }

                      // Delete from Firestore DB (members, bookings, and schedules)
                      await deleteMemberFromDB(targetId, targetName, targetPhone);
                    }}
                    className="flex-1 px-4 py-3 bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold rounded-xl shadow-[0_0_20px_rgba(225,29,72,0.5)] transition-all flex items-center justify-center gap-1 border border-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>영구 삭제 확정</span>
                  </button>

                  <button 
                    type="button"
                    onClick={() => setDeletingMember(null)}
                    className="flex-1 px-4 py-3 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl transition-all"
                  >
                    취소 (삭제 중단)
                  </button>
                </div>
              </>
            )}

          </div>
        </div>
      )}
    </div>
  );
};
