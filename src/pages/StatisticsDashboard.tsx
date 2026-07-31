import { safeFormat, safeDate } from '../utils/safeDate';
import React, { useMemo, useState } from 'react';
import { useTicketStore } from '../store/ticketStore';
import { useCounselorStore } from '../store/counselorStore';
import { useScheduleStore } from '../store/scheduleStore';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer, Cell, AreaChart, Area } from 'recharts';
import { LESSON_CATEGORIES, GOLF_INSTRUCTORS } from '../constants';
import { TrendingUp, AlertTriangle, Users, Award } from 'lucide-react';
import { format, subDays, isSameDay, startOfYear, startOfMonth, subMonths, isAfter } from 'date-fns';

export const StatisticsDashboard = () => {
  const { tickets: allTickets } = useTicketStore();
  const { counselors } = useCounselorStore();
  const { events: allEvents } = useScheduleStore();
  
  const tickets = useMemo(() => {
    return allTickets.filter(t => {
      const assignedId = (t as any).instructor_id || (t as any).counselor_id;
      if (assignedId) {
        const counselor = counselors.find(c => c.id === assignedId);
        if (counselor && (counselor.id || '').toLowerCase().startsWith('admin')) {
          return false;
        }
      }
      return true;
    });
  }, [allTickets, counselors]);

  const [period, setPeriod] = useState('month'); // day, week, month, year

  const stats = useMemo(() => {
    let filteredTickets = tickets;
    let filteredEvents = allEvents;
    const now = new Date();
    
    const getTargetDate = (t: any) => t.reservation_time ? safeDate(t.reservation_time) : (t.created_at ? safeDate(t.created_at) : new Date());
    
    if (period === 'day') {
      filteredTickets = tickets.filter(t => isSameDay(getTargetDate(t), now));
      filteredEvents = allEvents.filter(e => e.start && isSameDay(safeDate(e.start), now));
    } else if (period === 'week') {
      const start = subDays(now, 7);
      filteredTickets = tickets.filter(t => isAfter(getTargetDate(t), start));
      filteredEvents = allEvents.filter(e => e.start && isAfter(safeDate(e.start), start));
    } else if (period === 'month') {
      const start = startOfMonth(now);
      filteredTickets = tickets.filter(t => isAfter(getTargetDate(t), start));
      filteredEvents = allEvents.filter(e => e.start && isAfter(safeDate(e.start), start));
    } else if (period === 'year') {
      const start = startOfYear(now);
      filteredTickets = tickets.filter(t => isAfter(getTargetDate(t), start));
      filteredEvents = allEvents.filter(e => e.start && isAfter(safeDate(e.start), start));
    }

    const byInstructor = (counselors.length > 0 ? counselors : GOLF_INSTRUCTORS).map(inst => {
      const count = filteredTickets.filter(t => (t as any).instructor_id === inst.id || (t as any).counselor_id === inst.id).length;
      return { name: inst.name.includes('프로') ? inst.name : `${inst.name} 프로`, count };
    }).filter(item => item.count > 0);

    const byCategory = LESSON_CATEGORIES.map(category => {
      const count = filteredTickets.filter(t => t.category === category).length;
      return { name: category, count };
    }).filter(item => item.count > 0);

    const completed = filteredTickets.filter(t => t.status === '레슨완료').length;
    const total = filteredTickets.length;
    const completionRate = total === 0 ? 0 : Math.round((completed / total) * 100);
    const canceledOrNoShow = filteredTickets.filter(t => t.status === '예약취소' || t.status === '노쇼').length;
    
    // Trend for last 7 days
    const trend = Array.from({ length: 7 }).map((_, i) => {
      const d = subDays(new Date(), 6 - i);
      const count = tickets.filter(t => t.created_at && isSameDay(safeDate(t.created_at), d)).length;
      const completedCount = tickets.filter(t => t.created_at && isSameDay(safeDate(t.created_at), d) && t.status === '레슨완료').length;
      return {
        date: format(d, 'MM/dd'),
        '예약 건수': count,
        '레슨완료 건수': completedCount
      };
    });

    return { byInstructor, byCategory, total, completed, completionRate, canceledOrNoShow, trend };
  }, [tickets, allEvents, period]);

  const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
  const PIE_COLORS = ['#34d399', '#60a5fa', '#fbbf24', '#f87171', '#a78bfa', '#f472b6'];

  return (
    <div className="flex flex-col p-2 gap-6 animate-fade-in-up pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-2 gap-4">
        <div>
          <h2 className="text-3xl font-bold text-gradient tracking-tight">레슨 통계 센터</h2>
          <p className="text-gray-400 mt-1 font-bold">프로 및 강사별 레슨 실적 및 과목별 현황 분석</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="flex items-center p-0.5 rounded-full border border-white/10 bg-[#15151a]">
            <button onClick={() => setPeriod('day')} className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all ${period === 'day' ? 'bg-[#1e2b47] text-[#5b9cf6]' : 'text-gray-400 hover:text-gray-200'}`}>오늘</button>
            <button onClick={() => setPeriod('week')} className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all ${period === 'week' ? 'bg-[#1e2b47] text-[#5b9cf6]' : 'text-gray-400 hover:text-gray-200'}`}>주간</button>
            <button onClick={() => setPeriod('month')} className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all ${period === 'month' ? 'bg-[#1e2b47] text-[#5b9cf6]' : 'text-gray-400 hover:text-gray-200'}`}>월간</button>
            <button onClick={() => setPeriod('year')} className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all ${period === 'year' ? 'bg-[#1e2b47] text-[#5b9cf6]' : 'text-gray-400 hover:text-gray-200'}`}>전체</button>
          </div>
        </div>
      </div>
      
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Users className="w-16 h-16 text-emerald-500" />
          </div>
          <p className="text-gray-400 font-medium mb-1 uppercase tracking-wider text-xs">총 레슨 예약 건수</p>
          <p className="text-4xl font-normal text-white mt-2">{stats.total}<span className="text-sm text-gray-400 ml-1">건</span></p>
        </div>

        <div className="glass-panel p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <TrendingUp className="w-16 h-16 text-blue-500" />
          </div>
          <p className="text-gray-400 font-medium mb-1 uppercase tracking-wider text-xs">레슨 완료 건수</p>
          <p className="text-4xl font-normal text-blue-400 mt-2">{stats.completed}<span className="text-sm text-gray-400 ml-1">건</span></p>
        </div>
        
        <div className="glass-panel p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Award className="w-16 h-16 text-emerald-400" />
          </div>
          <p className="text-gray-400 font-medium mb-1 uppercase tracking-wider text-xs">레슨 완료율</p>
          <p className="text-4xl font-normal text-emerald-400 mt-2">{stats.completionRate}%</p>
        </div>
        
        <div className="glass-panel p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <AlertTriangle className="w-16 h-16 text-rose-500" />
          </div>
          <p className="text-gray-400 font-medium mb-1 uppercase tracking-wider text-xs">취소 및 노쇼 건수</p>
          <p className="text-4xl font-normal text-rose-400 mt-2">{stats.canceledOrNoShow}<span className="text-sm text-gray-400 ml-1">건</span></p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4 flex-1 min-h-0">
        {/* Trend Area Chart */}
        <div className="glass-panel p-4 md:p-5 flex flex-col min-h-[280px]">
          <h3 className="text-sm font-medium text-gray-200 mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" /> 주간 레슨 예약 및 완료 추이
          </h3>
          <div className="flex-1 w-full h-full min-h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.trend} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorReceipt" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorDone" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="date" stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} dy={5} />
                <YAxis stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} />
                <RechartsTooltip 
                  contentStyle={{ backgroundColor: 'rgba(17, 24, 39, 0.95)', borderColor: 'rgba(16, 185, 129, 0.3)', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }} 
                  itemStyle={{ color: '#e5e7eb', fontSize: '12px' }}
                />
                <Legend verticalAlign="top" height={24} iconType="circle" wrapperStyle={{ fontSize: '11px', color: '#9ca3af' }}/>
                <Area type="monotone" dataKey="예약 건수" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorReceipt)" />
                <Area type="monotone" dataKey="레슨완료 건수" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorDone)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Bar Chart */}
        <div className="glass-panel p-4 md:p-5 flex flex-col min-h-[300px]">
          <h3 className="text-sm font-medium text-gray-200 mb-4">레슨 과목별 신청 비중</h3>
          <div className="flex-1 w-full h-full min-h-[240px] relative">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={stats.byCategory} margin={{ top: 10, right: 35, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                <XAxis type="number" stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis 
                  dataKey="name" 
                  type="category" 
                  stroke="#e5e7eb" 
                  fontSize={11} 
                  tickLine={false} 
                  axisLine={false} 
                  width={150}
                  tick={({ x, y, payload }) => {
                    const text = payload.value || '';
                    const shortText = text.length > 15 ? text.substring(0, 14) + '…' : text;
                    return (
                      <g transform={`translate(${x},${y})`}>
                        <text x={-6} y={4} textAnchor="end" fill="#e5e7eb" fontSize={11} fontWeight={500}>
                          <title>{text}</title>
                          {shortText}
                        </text>
                      </g>
                    );
                  }}
                />
                <RechartsTooltip 
                  cursor={{ fill: 'rgba(255,255,255,0.05)' }} 
                  contentStyle={{ backgroundColor: 'rgba(17, 24, 39, 0.95)', borderColor: 'rgba(255,255,255,0.2)', borderRadius: '8px' }}
                  itemStyle={{ color: '#fff', fontSize: '12px' }}
                />
                <Bar dataKey="count" fill="#8b5cf6" radius={[0, 4, 4, 0]} barSize={22} name="레슨 건수">
                  {stats.byCategory.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      
      {/* Instructor Bar Chart */}
      <div className="glass-panel p-4 md:p-5 min-h-[200px] flex flex-col shrink-0">
        <h3 className="text-sm font-medium text-gray-200 mb-4">담당 강사/프로별 레슨 배정 현황</h3>
        <div className="flex-1 w-full min-h-[150px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats.byInstructor} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} dy={5} />
              <YAxis stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} />
              <RechartsTooltip 
                cursor={{ fill: 'rgba(255,255,255,0.05)' }} 
                contentStyle={{ backgroundColor: 'rgba(17, 24, 39, 0.95)', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '8px' }} 
              />
              <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={40} name="담당 레슨 건수">
                {stats.byInstructor.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

