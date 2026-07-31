import { safeFormat } from '../utils/safeDate';
import { safeDate } from '../utils/safeDate';
import React, { useMemo, useState, useEffect } from 'react';
import { useTicketStore } from '../store/ticketStore';
import { useScheduleStore } from '../store/scheduleStore';
import { useAuthStore } from '../store/authStore';
import { useCounselorStore } from '../store/counselorStore';
import { LESSON_CATEGORIES } from '../constants';
import { Tooltip as RechartsTooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import { Users, Clock, Search, AlertTriangle, CheckCircle, Calendar as CalendarIcon, UserX, Award } from 'lucide-react';
import { subDays, isAfter, startOfMonth, isSameDay } from 'date-fns';
import clsx from 'clsx';
import { TicketDetailModal } from '../components/TicketDetailModal';
import { LessonBooking } from '../types';

export const CounselorLoadDashboard = () => {
  const { tickets } = useTicketStore();
  const { events } = useScheduleStore();
  const { role, user } = useAuthStore();
  const counselors = useCounselorStore(state => state.counselors);
  const [period, setPeriod] = useState('all'); // 'day', 'week', 'month', 'all'
  const [memberSearch, setMemberSearch] = useState('');
  
  const isCounselor = role === 'counselor';
  const [selectedCounselorId, setSelectedCounselorId] = useState<string>(isCounselor ? (user?.uid || 'all') : 'all');
  const [selectedTicket, setSelectedTicket] = useState<LessonBooking | null>(null);

  useEffect(() => {
    if (isCounselor && user?.uid) {
      setSelectedCounselorId(user.uid);
    }
  }, [isCounselor, user]);

  const stats = useMemo(() => {
    const now = new Date();
    
    let filteredTickets = tickets;
    let filteredEvents = events;
    
    const getTargetDate = (t: any) => t.reservation_time ? safeDate(t.reservation_time) : (t.created_at ? safeDate(t.created_at) : new Date());

    if (period === 'day') {
      filteredTickets = tickets.filter(t => isSameDay(getTargetDate(t), now));
      filteredEvents = events.filter(e => isSameDay(safeDate(e.start), now));
    } else if (period === 'week') {
      const start = subDays(now, 7);
      filteredTickets = tickets.filter(t => isAfter(getTargetDate(t), start));
      filteredEvents = events.filter(e => isAfter(safeDate(e.start), start));
    } else if (period === 'month') {
      const start = startOfMonth(now);
      filteredTickets = tickets.filter(t => isAfter(getTargetDate(t), start));
      filteredEvents = events.filter(e => isAfter(safeDate(e.start), start));
    }

    if (isCounselor && user?.uid) {
      filteredTickets = filteredTickets.filter(t => ((t as any).instructor_id || (t as any).counselor_id) === user.uid);
    } else if (selectedCounselorId !== 'all') {
      filteredTickets = filteredTickets.filter(t => ((t as any).instructor_id || (t as any).counselor_id) === selectedCounselorId);
    }

    let activeCounselors = counselors.filter(c => !(c.id || '').toLowerCase().startsWith('admin'));
    if (isCounselor && user?.uid) {
      activeCounselors = counselors.filter(c => c.id === user.uid);
    } else if (selectedCounselorId !== 'all') {
      activeCounselors = counselors.filter(c => c.id === selectedCounselorId);
    }

    const loadByCounselor = activeCounselors.map(counselor => {
      const counselorTickets = filteredTickets.filter(t => ((t as any).instructor_id || (t as any).counselor_id) === counselor.id && t.status !== '예약취소');
      
      let estimatedMinutes = 0;
      let actualTicketCount = 0;

      counselorTickets.forEach(t => {
        let durationMinutes = 30;
        
        if ((t as any).reservation_time && (t as any).reservation_end_time) {
          const start = safeDate((t as any).reservation_time).getTime();
          const end = safeDate((t as any).reservation_end_time).getTime();
          durationMinutes = Math.max(30, (end - start) / (1000 * 60));
        }

        actualTicketCount++;
        estimatedMinutes += durationMinutes;
      });

      const totalHours = (estimatedMinutes / 60).toFixed(1);

      return {
        id: counselor.id,
        name: counselor.name,
        title: counselor.title || '프로',
        count: actualTicketCount,
        minutes: estimatedMinutes,
        hours: parseFloat(totalHours),
      };
    });

    // Category breakdown
    const categoryCounts: Record<string, number> = {};
    LESSON_CATEGORIES.forEach(cat => { categoryCounts[cat] = 0; });

    filteredTickets.forEach(t => {
      if (t.status !== '예약취소') {
        const cat = t.category || '기타';
        categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      }
    });

    const categoryData = Object.entries(categoryCounts).map(([name, value]) => ({
      name,
      value
    })).filter(item => item.value > 0);

    // Member Statistics aggregation
    const memberMap: Record<string, {
      name: string;
      phone: string;
      total: number;
      completed: number;
      confirmed: number;
      pending: number;
      noShow: number;
      canceled: number;
      lastLessonDate?: string | number;
    }> = {};

    filteredTickets.forEach(t => {
      const key = `${t.member_name || '이름없음'}_${t.phone_number || ''}`;
      if (!memberMap[key]) {
        memberMap[key] = {
          name: t.member_name || '미입력',
          phone: t.phone_number || '-',
          total: 0,
          completed: 0,
          confirmed: 0,
          pending: 0,
          noShow: 0,
          canceled: 0,
          lastLessonDate: t.reservation_time || t.created_at
        };
      }

      const m = memberMap[key];
      m.total += 1;

      if (t.status === '레슨완료') m.completed += 1;
      else if (t.status === '예약확정') m.confirmed += 1;
      else if (t.status === '예약대기') m.pending += 1;
      else if (t.status === '노쇼') m.noShow += 1;
      else if (t.status === '예약취소') m.canceled += 1;

      if (t.reservation_time && (!m.lastLessonDate || safeDate(t.reservation_time) > safeDate(m.lastLessonDate))) {
        m.lastLessonDate = t.reservation_time;
      }
    });

    const memberStats = Object.values(memberMap).sort((a, b) => b.total - a.total);

    const totalLessonCount = filteredTickets.filter(t => t.status === '레슨완료' || t.status === '예약확정').length;
    const totalNoShowCount = filteredTickets.filter(t => t.status === '노쇼').length;
    const totalLessonMinutes = loadByCounselor.reduce((acc, curr) => acc + curr.minutes, 0);

    return {
      loadByCounselor,
      categoryData,
      memberStats,
      totalLessonCount,
      totalNoShowCount,
      totalLessonHours: (totalLessonMinutes / 60).toFixed(1)
    };
  }, [tickets, events, period, counselors, selectedCounselorId, isCounselor, user]);

  const filteredMemberStats = useMemo(() => {
    if (!memberSearch.trim()) return stats.memberStats;
    const q = memberSearch.toLowerCase();
    return stats.memberStats.filter(m => (m.name || '').toLowerCase().includes(q) || (m.phone || '').includes(q));
  }, [stats.memberStats, memberSearch]);

  const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4'];

  return (
    <div className="flex flex-col h-full space-y-5 animate-fade-in pb-10">
      {/* Top Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-apple-gray/50 p-4 rounded-2xl border border-apple-border">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Award className="w-6 h-6 text-emerald-400" />
            {role === 'counselor' ? '나의 레슨 실적 및 강습 분석' : '강사별 레슨 실적 및 강습 분석'}
          </h1>
          <p className="text-xs text-gray-400 mt-1">기간별 진행 레슨 건수, 누적 강습 시간 및 과목별 비중 분석 데이터입니다</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Counselor selector if admin */}
          {!isCounselor && counselors.length > 1 && (
            <select
              value={selectedCounselorId}
              onChange={e => setSelectedCounselorId(e.target.value)}
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="all">전체 강사 / 프로</option>
              {counselors.map(c => (
                <option key={c.id} value={c.id}>{c.name.includes('프로') ? c.name : `${c.name} 프로`}</option>
              ))}
            </select>
          )}

          {/* Period selector */}
          <div className="flex bg-black/40 p-1 rounded-xl border border-white/10">
            {[
              { id: 'all', label: '전체' },
              { id: 'day', label: '오늘' },
              { id: 'week', label: '최근 7일' },
              { id: 'month', label: '이번달' }
            ].map(p => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={clsx(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap",
                  period === p.id ? "bg-emerald-500 text-black font-bold" : "text-gray-400 hover:text-white"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="glass-panel p-4 md:p-5 rounded-2xl border border-emerald-500/20 bg-emerald-950/20 flex items-center gap-3">
          <div className="w-10 h-10 md:w-12 md:h-12 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <Users className="w-5 h-5 md:w-6 md:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider truncate">진행/완료 레슨</p>
            <p className="text-xl md:text-2xl font-bold text-white mt-0.5">{stats.totalLessonCount}<span className="text-xs font-normal text-gray-400 ml-1">건</span></p>
          </div>
        </div>

        <div className="glass-panel p-4 md:p-5 rounded-2xl border border-blue-500/20 bg-blue-950/20 flex items-center gap-3">
          <div className="w-10 h-10 md:w-12 md:h-12 rounded-2xl bg-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
            <Clock className="w-5 h-5 md:w-6 md:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider truncate">총 강습 시간</p>
            <p className="text-xl md:text-2xl font-bold text-white mt-0.5">{stats.totalLessonHours}<span className="text-xs font-normal text-gray-400 ml-1">시간</span></p>
          </div>
        </div>

        <div className="glass-panel p-4 md:p-5 rounded-2xl border border-rose-500/20 bg-rose-950/20 flex items-center gap-3 col-span-2 md:col-span-1">
          <div className="w-10 h-10 md:w-12 md:h-12 rounded-2xl bg-rose-500/20 flex items-center justify-center text-rose-400 shrink-0">
            <UserX className="w-5 h-5 md:w-6 md:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-rose-300 uppercase tracking-wider truncate">누적 노쇼 건수</p>
            <p className="text-xl md:text-2xl font-bold text-rose-300 mt-0.5">{stats.totalNoShowCount}<span className="text-xs font-normal text-rose-400 ml-1">건</span></p>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Table: Lessons per Instructor (No chart) */}
        <div className="glass-panel p-4 md:p-6 rounded-2xl border border-white/10 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-400" />
              강사별 레슨 건수 및 시간 실적
            </h3>
            <span className="text-xs text-gray-400 font-medium">총 {stats.loadByCounselor.length}명</span>
          </div>

          <div className="overflow-x-auto custom-scrollbar border border-white/10 rounded-xl flex-1">
            <table className="w-full text-left border-collapse min-w-[320px]">
              <thead>
                <tr className="bg-white/5 border-b border-white/10 text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                  <th className="p-3">강사 / 프로</th>
                  <th className="p-3 text-center">레슨 건수</th>
                  <th className="p-3 text-right">총 강습 시간</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {stats.loadByCounselor.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="p-6 text-center text-gray-500">
                      등록된 강사 실적 데이터가 없습니다.
                    </td>
                  </tr>
                ) : (
                  stats.loadByCounselor.map((c) => (
                    <tr key={c.id} className="hover:bg-white/5 transition-colors">
                      <td className="p-3 font-bold text-white flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-extrabold shrink-0">
                          {c.name.slice(0, 1)}
                        </div>
                        <span className="text-sm">{c.name.includes('프로') ? c.name : `${c.name} ${c.title}`}</span>
                      </td>
                      <td className="p-3 text-center font-bold text-emerald-400 font-mono text-sm">
                        {c.count}건
                      </td>
                      <td className="p-3 text-right font-bold text-blue-300 font-mono text-sm">
                        {c.hours}시간 <span className="text-[11px] text-gray-400 font-normal">({c.minutes}분)</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pie Chart: Lessons per Category */}
        <div className="glass-panel p-4 md:p-6 rounded-2xl border border-white/20 flex flex-col">
          <h3 className="text-base font-bold text-white mb-3">레슨 과목별 비중</h3>
          <div className="flex flex-col xl:flex-row items-center justify-between gap-4 min-h-[240px]">
            <div className="h-56 w-full xl:w-1/2 min-w-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.categoryData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={70}
                    paddingAngle={4}
                    dataKey="value"
                    labelLine={false}
                    label={({ percent }) => (percent && percent >= 0.05 ? `${(percent * 100).toFixed(0)}%` : '')}
                  >
                    {stats.categoryData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <RechartsTooltip 
                    contentStyle={{ backgroundColor: 'rgba(17, 24, 39, 0.95)', borderColor: 'rgba(255,255,255,0.2)', borderRadius: '12px', color: '#fff' }}
                    formatter={(value: any, name: any) => [`${value}건`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Structured Category Legend - Prevents text clipping */}
            <div className="w-full xl:w-1/2 flex flex-col justify-center space-y-2 pt-2 xl:pt-0 xl:border-l border-white/10 xl:pl-4">
              {stats.categoryData.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">등록된 레슨 내역이 없습니다.</p>
              ) : (
                stats.categoryData.map((cat, idx) => {
                  const total = stats.categoryData.reduce((acc, c) => acc + c.value, 0);
                  const pct = total > 0 ? ((cat.value / total) * 100).toFixed(0) : '0';
                  return (
                    <div key={cat.name} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg hover:bg-white/5 transition-colors">
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                        <span className="truncate font-medium text-gray-200" title={cat.name}>{cat.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                        <span className="text-emerald-400 font-bold">{cat.value}건</span>
                        <span className="text-gray-400 text-[11px] font-normal">({pct}%)</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Member Lesson Breakdown Summary */}
      <div className="glass-panel p-4 md:p-6 rounded-2xl border border-white/10 flex flex-col space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" /> 담당 회원별 레슨 완수 실적
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">강사별 레슨 완수 횟수 및 노쇼 내역 요약 정보입니다 (수강권 잔여 및 회원관리는 '회원 수강권 관리' 메뉴 이용)</p>
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={memberSearch}
              onChange={e => setMemberSearch(e.target.value)}
              placeholder="회원 이름 / 연락처 검색..."
              className="w-full pl-9 pr-4 py-2 bg-black/40 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Member Table */}
        <div className="overflow-x-auto custom-scrollbar border border-white/10 rounded-xl">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="bg-white/5 border-b border-white/10 text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">
                <th className="p-3 md:p-4">회원 성함 / 연락처</th>
                <th className="p-3 md:p-4 text-center">총 레슨 신청</th>
                <th className="p-3 md:p-4 text-center text-blue-400">완료 레슨</th>
                <th className="p-3 md:p-4 text-center text-emerald-400">확정 레슨</th>
                <th className="p-3 md:p-4 text-center text-rose-400">노쇼 / 취소</th>
                <th className="p-3 md:p-4 text-right">최근 레슨 일시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs whitespace-nowrap">
              {filteredMemberStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-500">
                    집계된 레슨 실적 데이터가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredMemberStats.map((member, idx) => (
                  <tr key={idx} className="hover:bg-white/5 transition-colors">
                    <td className="p-3 md:p-4 font-bold text-white">
                      <div>{member.name}</div>
                      <div className="text-[11px] text-gray-400 font-mono font-normal">{member.phone}</div>
                    </td>
                    <td className="p-3 md:p-4 text-center font-bold text-white">
                      {member.total}회
                    </td>
                    <td className="p-3 md:p-4 text-center font-bold text-blue-300">
                      {member.completed}회
                    </td>
                    <td className="p-3 md:p-4 text-center font-bold text-emerald-300">
                      {member.confirmed}회
                    </td>
                    <td className="p-3 md:p-4 text-center font-bold">
                      {(member.noShow > 0 || member.canceled > 0) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold text-[11px]">
                          <AlertTriangle className="w-3 h-3" />
                          노쇼 {member.noShow} / 취소 {member.canceled}
                        </span>
                      ) : (
                        <span className="text-gray-500 font-normal">0회</span>
                      )}
                    </td>
                    <td className="p-3 md:p-4 text-right font-mono text-gray-400">
                      {member.lastLessonDate ? safeFormat(member.lastLessonDate, 'MM.dd(EEE) HH:mm') : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedTicket && (
        <TicketDetailModal ticket={selectedTicket} onClose={() => setSelectedTicket(null)} />
      )}
    </div>
  );
};
