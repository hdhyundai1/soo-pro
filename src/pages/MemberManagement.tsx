import React, { useState, useMemo } from 'react';
import { useMemberStore, Member } from '../store/memberStore';
import { useTicketStore } from '../store/ticketStore';
import { useFirestore } from '../hooks/useFirestore';
import { Search, Plus, UserCheck, AlertTriangle, CheckCircle, Clock, Edit3, Trash2, Calendar, FileText, Target, Zap } from 'lucide-react';
import clsx from 'clsx';
import { safeFormat } from '../utils/safeDate';

export const MemberManagement: React.FC = () => {
  const members = useMemberStore(state => state.members);
  const tickets = useTicketStore(state => state.tickets);
  const { addOrUpdateMember, updateMemberAllowedLessons, deleteMemberFromDB } = useFirestore();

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
  const [quickAllowedCount, setQuickAllowedCount] = useState(10);
  const [deletingMember, setDeletingMember] = useState<{ id: string; name: string } | null>(null);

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
    await updateMemberAllowedLessons(quickEditMember.id, Number(quickAllowedCount) || 0);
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
        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-white/10 bg-white/5">
          <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">전체 등록 회원</p>
          <p className="text-xl sm:text-2xl font-bold text-white mt-1">{totalMemberCount}<span className="text-xs text-gray-400 font-normal ml-1">명</span></p>
        </div>

        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-blue-500/20 bg-blue-950/20">
          <p className="text-[11px] font-bold text-blue-400 uppercase tracking-wider">총 레슨 완수 건수</p>
          <p className="text-xl sm:text-2xl font-bold text-blue-300 mt-1">{totalCompletedLessons}<span className="text-xs text-blue-400/70 font-normal ml-1">회</span></p>
        </div>

        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-emerald-500/20 bg-emerald-950/20">
          <p className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">전체 잔여 레슨</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-300 mt-1">{totalRemainingLessons}<span className="text-xs text-emerald-400/70 font-normal ml-1">회</span></p>
        </div>

        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-amber-500/20 bg-amber-950/20">
          <p className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">수강권 재결제 임박</p>
          <p className="text-xl sm:text-2xl font-bold text-amber-300 mt-1">{urgentCount}<span className="text-xs text-amber-400/70 font-normal ml-1">명</span></p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="glass-panel p-3 rounded-2xl border border-white/10 flex flex-col md:flex-row items-center justify-between gap-3">
        {/* CRM Filter Tabs */}
        <div className="flex bg-black/40 p-1 rounded-xl border border-white/10 w-full md:w-auto overflow-x-auto">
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
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap",
                filterTab === tab.id ? "bg-emerald-500 text-black font-bold" : "text-gray-400 hover:text-white"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="회원 성함 / 연락처 검색..."
            className="w-full pl-9 pr-3 py-1.5 bg-black/40 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Members Table Area */}
      <div className="glass-panel rounded-2xl border border-white/10 overflow-hidden flex-1 flex flex-col min-h-[300px]">
        <div className="overflow-x-auto custom-scrollbar flex-1">
          <table className="w-full text-left border-collapse min-w-[620px]">
            <thead>
              <tr className="bg-white/5 border-b border-white/10 text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">
                <th className="py-2 px-2">회원 성함 / 프로필</th>
                <th className="py-2 px-1 text-center">총권</th>
                <th className="py-2 px-1 text-center text-blue-400">완료</th>
                <th className="py-2 px-1 text-center text-emerald-400">잔여</th>
                <th className="py-2 px-1 text-center text-rose-400">노쇼</th>
                <th className="py-2 px-2 text-right">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-[11px] whitespace-nowrap">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-500">
                    조건에 해당하는 회원 데이터가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member, idx) => {
                  const remaining = member.total_allowed_lessons - member.completed_count;
                  return (
                    <tr key={member.id ? `${member.id}_${idx}` : `mem_${idx}`} className="hover:bg-white/5 transition-colors">
                      <td className="py-2 px-2 font-bold text-white">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold text-white truncate max-w-[100px]">{member.name}</span>
                            <span className="text-[9px] px-1 rounded bg-white/10 text-gray-300 font-normal">
                              {member.hand || '우타'}
                            </span>
                          </div>
                          <div className="text-[9px] text-gray-400 font-mono font-normal">
                            {member.phone_number || '연락처 미입력'}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-1 text-center">
                        <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-white/5 border border-white/10 rounded-lg font-bold text-white text-[10px]">
                          <span>{member.total_allowed_lessons}</span>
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
                            className="p-0.5 hover:bg-white/10 rounded text-emerald-400 transition-colors"
                            title="수강권 횟수 변경"
                          >
                            <Edit3 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-2 px-1 text-center font-bold text-blue-300 text-[10px]">
                        {member.completed_count}
                      </td>
                      <td className="py-2 px-1 text-center">
                        <span className={clsx(
                          "px-1.5 py-0.5 rounded-full text-[10px] font-bold border inline-block",
                          remaining > 3 ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" :
                          remaining > 0 ? "bg-amber-500/20 text-amber-300 border-amber-500/30" :
                          "bg-red-500/20 text-red-300 border-red-500/30"
                        )}>
                          {remaining}
                        </span>
                      </td>
                      <td className="py-2 px-1 text-center">
                        {member.no_show_count > 0 ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold text-[9px]">
                            {member.no_show_count}
                          </span>
                        ) : (
                          <span className="text-gray-500 font-normal text-[10px]">0</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setSelectedMemberKey(member.id)}
                            className="px-1.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[9px] font-semibold transition-colors"
                          >
                            상세
                          </button>
                          <button
                            onClick={() => openEditModal(member)}
                            className="p-1 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors"
                            title="회원 정보 수정"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingMember({ id: member.id, name: member.name })}
                            className="p-1 hover:bg-red-500/20 rounded-lg text-gray-400 hover:text-red-400 transition-colors"
                            title="회원 삭제"
                          >
                            <Trash2 className="w-3 h-3" />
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
        <div className="px-4 py-2 border-t border-white/10 text-[11px] text-gray-400 flex items-center justify-between">
          <span>조회 회원 {filteredMembers.length}명 / 전체 {combinedMembersList.length}명</span>
          <span>골프 아카데미 수강권 & 레슨 CRM</span>
        </div>
      </div>

      {/* Quick Allowed Lessons Edit Modal */}
      {quickEditMember && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-apple-gray border border-white/10 rounded-2xl p-6 w-full max-w-sm space-y-4 animate-scale-up">
            <h3 className="text-base font-bold text-white">수강권 횟수 즉시 변경 / 충전</h3>
            <p className="text-xs text-gray-400">
              <strong className="text-white">{quickEditMember.name}</strong> 회원의 레슨 수강권을 충전하거나 수정합니다.
            </p>

            {/* Quick Increment Buttons */}
            <div className="grid grid-cols-4 gap-1.5">
              {[+1, +5, +10, +20].map(inc => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => setQuickAllowedCount(prev => prev + inc)}
                  className="py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-bold transition-colors"
                >
                  +{inc}회
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-300 mb-1">총 수강권 부여 횟수 (회)</label>
              <input
                type="number"
                min="0"
                value={quickAllowedCount}
                onChange={e => setQuickAllowedCount(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white font-bold text-base focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickEditMember(null)}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-gray-300 text-xs font-semibold rounded-xl"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveQuickAllowed}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold rounded-xl"
              >
                저장하기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Member Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveMember} className="bg-apple-gray border border-white/10 rounded-2xl p-6 w-full max-w-md space-y-4 animate-scale-up">
            <h3 className="text-lg font-bold text-white">
              {editingMember ? '회원 정보 & 수강권 수정' : '신규 회원 및 수강권 등록'}
            </h3>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 font-bold mb-1">회원 성함 *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    placeholder="예: 홍길동"
                    className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 font-bold mb-1">연락처 *</label>
                  <input
                    type="text"
                    required
                    value={formPhone}
                    onChange={e => setFormPhone(e.target.value)}
                    placeholder="010-1234-5678"
                    className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 font-bold mb-1">주사용 타석</label>
                  <select
                    value={formHand}
                    onChange={e => setFormHand(e.target.value as any)}
                    className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="우타" className="bg-apple-gray">우타 (Right)</option>
                    <option value="좌타" className="bg-apple-gray">좌타 (Left)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-300 font-bold mb-1">골프 구력/수준</label>
                  <select
                    value={formSkillLevel}
                    onChange={e => setFormSkillLevel(e.target.value as any)}
                    className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="입문" className="bg-apple-gray">입문 (Golf Beginner)</option>
                    <option value="초급" className="bg-apple-gray">초급 (100타+)</option>
                    <option value="중급" className="bg-apple-gray">중급 (90타 전후)</option>
                    <option value="상급" className="bg-apple-gray">상급 (80타 싱글)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1">수강권 부여 횟수 *</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    required
                    value={formAllowedLessons}
                    onChange={e => setFormAllowedLessons(parseInt(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFormAllowedLessons(10)}
                      className="px-2 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs"
                    >
                      10회
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormAllowedLessons(20)}
                      className="px-2 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs"
                    >
                      20회
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1">레슨 목표</label>
                <input
                  type="text"
                  value={formTargetGoal}
                  onChange={e => setFormTargetGoal(e.target.value)}
                  placeholder="예: 드라이버 비거리 증대, 어프로치 슬라이스 방지"
                  className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1">특이사항 메모</label>
                <textarea
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  placeholder="보유 클럽 브랜드, 피팅 스펙, 기타 특이사항..."
                  className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-gray-300 text-xs font-semibold rounded-xl"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold rounded-xl"
              >
                저장하기
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Member Detailed Lesson History Modal */}
      {selectedMemberData && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-apple-gray border border-white/10 rounded-2xl p-6 w-full max-w-lg max-h-[85vh] flex flex-col space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  {selectedMemberData.name} 회원의 레슨 내역
                </h3>
                <p className="text-xs text-gray-400">{selectedMemberData.phone_number} | {selectedMemberData.hand} | {selectedMemberData.skill_level}</p>
              </div>
              <button
                onClick={() => setSelectedMemberKey(null)}
                className="p-1 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Summary badges */}
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-2 bg-black/40 p-3 rounded-xl border border-white/10 text-center text-xs">
                <div>
                  <p className="text-gray-400">총 수강권</p>
                  <p className="text-base font-bold text-white">{selectedMemberData.total_allowed_lessons}회</p>
                </div>
                <div>
                  <p className="text-blue-400">완료 레슨</p>
                  <p className="text-base font-bold text-blue-300">{selectedMemberData.completed_count}회</p>
                </div>
                <div>
                  <p className="text-emerald-400">잔여 레슨</p>
                  <p className="text-base font-bold text-emerald-300">
                    {selectedMemberData.total_allowed_lessons - selectedMemberData.completed_count}회
                  </p>
                </div>
                <div>
                  <p className="text-purple-400">노쇼 건수</p>
                  <p className="text-base font-bold text-purple-300">{selectedMemberData.no_show_count}회</p>
                </div>
              </div>

              {/* Quick Pass Extension Action */}
              <div className="flex items-center justify-between p-2.5 bg-emerald-950/30 border border-emerald-500/30 rounded-xl text-xs">
                <span className="text-emerald-300 font-bold flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-emerald-400" /> 수강권 연장/재등록:
                </span>
                <div className="flex gap-1.5">
                  <button
                    onClick={async () => {
                      const newTotal = selectedMemberData.total_allowed_lessons + 10;
                      await updateMemberAllowedLessons(selectedMemberData.id, newTotal);
                      alert(`수강권이 10회 연장되어 총 ${newTotal}회가 되었습니다.`);
                    }}
                    className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-[11px] rounded-lg transition-colors"
                  >
                    +10회 연장
                  </button>
                  <button
                    onClick={async () => {
                      const newTotal = selectedMemberData.total_allowed_lessons + 20;
                      await updateMemberAllowedLessons(selectedMemberData.id, newTotal);
                      alert(`수강권이 20회 연장되어 총 ${newTotal}회가 되었습니다.`);
                    }}
                    className="px-2.5 py-1 bg-teal-500 hover:bg-teal-400 text-black font-bold text-[11px] rounded-lg transition-colors"
                  >
                    +20회 연장
                  </button>
                </div>
              </div>
            </div>

            {/* Lesson Tickets List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-1">
              <h4 className="text-xs font-bold text-gray-300 mb-2">상세 레슨 이력 ({selectedMemberData.tickets.length}건)</h4>
              {selectedMemberData.tickets.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-xs">
                  등록된 레슨 예약 이력이 없습니다.
                </div>
              ) : (
                selectedMemberData.tickets.map((t, idx) => (
                  <div key={t.id ? `${t.id}_${idx}` : `t_${idx}`} className="p-3 bg-white/5 border border-white/10 rounded-xl space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-gray-300 font-semibold">
                        {t.reservation_time ? safeFormat(t.reservation_time, 'yyyy.MM.dd(EEE) HH:mm') : '일시 미지정'}
                      </span>
                      <span className={clsx("px-2 py-0.5 rounded-full text-[10px] font-bold border", {
                        'bg-amber-500/20 text-amber-300 border-amber-500/30': t.status === '예약대기',
                        'bg-emerald-500/20 text-emerald-300 border-emerald-500/30': t.status === '예약확정',
                        'bg-blue-500/20 text-blue-300 border-blue-500/30': t.status === '레슨완료',
                        'bg-purple-500/20 text-purple-300 border-purple-500/30': t.status === '노쇼',
                        'bg-rose-500/20 text-rose-300 border-rose-500/30': t.status === '예약취소'
                      })}>
                        {t.status === '예약대기' ? '접수대기' : t.status === '예약확정' ? '접수확정' : t.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-gray-400 text-[11px]">
                      <span>담당 프로: <strong className="text-white">{(t as any).counselor_name || (t as any).instructor_name || '담당 프로'}</strong></span>
                      <span>과목: <strong className="text-emerald-400">{t.category || '일반 레슨'}</strong></span>
                    </div>

                    {t.coaching_notes && (
                      <div className="mt-1 p-2 bg-black/40 rounded-lg text-emerald-300 text-[11px]">
                        📝 코칭메모: {t.coaching_notes}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-white/10 text-right">
              <button
                onClick={() => setSelectedMemberKey(null)}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingMember && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
          <div className="glass-panel w-full max-w-sm p-6 flex flex-col items-center text-center border border-red-500/30 rounded-3xl shadow-2xl">
            <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center mb-3 text-red-400">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white mb-2">회원 삭제 확인</h3>
            <p className="text-xs text-gray-300 mb-6 font-normal">
              '<strong className="text-white">{deletingMember.name}</strong>' 회원을 정말로 삭제하시겠습니까?
            </p>
            <div className="flex gap-2.5 w-full">
              <button 
                type="button"
                onClick={() => setDeletingMember(null)}
                className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 hover:bg-white/10 text-white text-xs font-bold rounded-xl transition-colors"
              >
                취소
              </button>
              <button 
                type="button"
                onClick={async () => {
                  const targetId = deletingMember.id;
                  setDeletingMember(null);
                  await deleteMemberFromDB(targetId);
                }}
                className="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white text-xs font-bold rounded-xl shadow-[0_0_15px_rgba(239,68,68,0.3)] transition-colors"
              >
                삭제하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
