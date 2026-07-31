import { safeFormat, safeDate } from '../utils/safeDate';
import React, { useState, useMemo } from 'react';
import { useTicketStore } from '../store/ticketStore';
import { useAuthStore } from '../store/authStore';
import { useCounselorStore } from '../store/counselorStore';
import { Search, ChevronLeft, ChevronRight, Edit2, Phone, Trash2, ArrowUpDown, ArrowDown, ArrowUp, Calendar, CheckCircle, Clock, AlertCircle, Zap, Plus, AlertTriangle } from 'lucide-react';
import { format, isToday, isThisWeek, isThisMonth } from 'date-fns';
import { LessonBooking } from '../types';
import clsx from 'clsx';
import { useFirestore } from '../hooks/useFirestore';
import { TicketDetailModal } from '../components/TicketDetailModal';
import { QuickBookingModal } from '../components/QuickBookingModal';

export const MainDashboard = () => {
  const { tickets: allTickets } = useTicketStore();
  const { role, user } = useAuthStore();
  const { counselors } = useCounselorStore();
  const { updateTicketStatus, deleteTicket, removeEventFromDB } = useFirestore();
  const [modalTicket, setModalTicket] = useState<LessonBooking | null>(null);
  const [selectedTickets, setSelectedTickets] = useState<Set<string>>(new Set());
  const [isQuickBookingOpen, setIsQuickBookingOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmText?: string;
    confirmColor?: 'red' | 'purple' | 'emerald' | 'blue';
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  const tickets = role === 'counselor' 
    ? allTickets.filter(t => ((t as any).instructor_id || (t as any).counselor_id) === user?.uid) 
    : allTickets;

  // Filter States
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<'day' | 'week' | 'month' | ''>('day');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  const dateFilteredTickets = React.useMemo(() => {
    if (!dateFilter) return tickets;
    return tickets.filter(t => {
      if (!t.created_at) return false;
      const d = safeDate(t.created_at);
      if (dateFilter === 'day' && !isToday(d)) return false;
      if (dateFilter === 'week' && !isThisWeek(d, { weekStartsOn: 1 })) return false;
      if (dateFilter === 'month' && !isThisMonth(d)) return false;
      return true;
    });
  }, [tickets, dateFilter]);

  // Summary counts
  const pendingAssign = dateFilteredTickets.filter(t => t.status === '예약대기').length;
  const inProgress = dateFilteredTickets.filter(t => t.status === '예약확정').length;
  const completed = dateFilteredTickets.filter(t => t.status === '레슨완료').length;
  const canceled = dateFilteredTickets.filter(t => t.status === '예약취소' || t.status === '노쇼').length;

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortIcon = (key: string) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-30 inline-block ml-1" />;
    return sortConfig.direction === 'asc' ? <ArrowUp className="w-3 h-3 inline-block ml-1" /> : <ArrowDown className="w-3 h-3 inline-block ml-1" />;
  };

  const filteredTickets = React.useMemo(() => {
    let result = dateFilteredTickets.filter(t => {
      if (statusFilter) {
        if (t.status !== statusFilter) return false;
      }
      
      if (searchQuery) {
        const q = (searchQuery || '').toLowerCase();
        const matchName = (t.member_name || '').toLowerCase().includes(q);
        const matchCategory = (t.category || '').toLowerCase().includes(q);
        const matchPhone = (t.phone_number || '').includes(q);
        return matchName || matchCategory || matchPhone;
      }
      return true;
    });

    if (sortConfig) {
      result = [...result].sort((a, b) => {
        let aVal: any = a[sortConfig.key as keyof LessonBooking] || '';
        let bVal: any = b[sortConfig.key as keyof LessonBooking] || '';

        if (sortConfig.key === 'created_at' || sortConfig.key === 'reservation_time') {
          aVal = safeDate(aVal).getTime();
          bVal = safeDate(bVal).getTime();
        }

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    } else {
      result = [...result].sort((a, b) => safeDate(b.created_at).getTime() - safeDate(a.created_at).getTime());
    }

    return result;
  }, [dateFilteredTickets, statusFilter, searchQuery, sortConfig]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const totalPages = Math.ceil(filteredTickets.length / itemsPerPage) || 1;
  const paginatedTickets = filteredTickets.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const toggleSelectAll = () => {
    if (selectedTickets.size === paginatedTickets.length) {
      setSelectedTickets(new Set());
    } else {
      setSelectedTickets(new Set(paginatedTickets.map(t => t.id!)));
    }
  };

  const toggleSelectTicket = (id: string) => {
    const newSet = new Set(selectedTickets);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedTickets(newSet);
  };

  const handleBulkStatusChange = async (newStatus: LessonBooking['status']) => {
    if (selectedTickets.size === 0) return;

    const selectedList = allTickets.filter(t => t.id && selectedTickets.has(t.id));
    if (selectedList.length === 0) return;

    if (newStatus === '노쇼') {
      const validForNoShow = selectedList.filter(t => t.status !== '레슨완료');
      if (validForNoShow.length === 0) {
        alert("선택한 항목 중 '노쇼' 처리할 수 있는 레슨이 없습니다. (레슨 완료건 제외)");
        return;
      }
      setConfirmModal({
        isOpen: true,
        title: '일괄 노쇼 처리',
        description: `선택한 ${validForNoShow.length}건의 레슨 예약을 '노쇼' 처리하시겠습니까?${validForNoShow.length < selectedList.length ? '\n(이미 완료된 레슨은 제외됩니다)' : ''}`,
        confirmText: '일괄 노쇼 처리',
        confirmColor: 'purple',
        onConfirm: async () => {
          try {
            await Promise.all(validForNoShow.map(t => {
              if (!t.id) return Promise.resolve();
              useTicketStore.getState().updateTicketStatus(t.id, '노쇼');
              return updateTicketStatus(t.id, '노쇼');
            }));
            setSelectedTickets(new Set());
          } catch (err) {
            console.error(err);
            alert('일괄 노쇼 처리 중 오류가 발생했습니다.');
          }
        }
      });
      return;
    }

    // Status order for progression: 예약대기 (0) -> 예약확정 (1) -> 레슨완료 (2)
    const statusPriority: Record<string, number> = {
      '예약대기': 0,
      '예약확정': 1,
      '레슨완료': 2,
      '예약취소': -1,
      '노쇼': -1
    };

    const targetPriority = statusPriority[newStatus] ?? 0;

    // Identify regressed items (e.g. attempting 레슨완료 -> 예약확정 or 예약대기)
    const regressingItems = selectedList.filter(t => {
      const currentP = statusPriority[t.status] ?? 0;
      return currentP > targetPriority && t.status !== '예약취소' && t.status !== '노쇼';
    });

    const doUpdate = async (items: LessonBooking[]) => {
      const itemsToUpdate = items.filter(t => t.status !== newStatus);
      if (itemsToUpdate.length === 0) {
        alert(`선택한 레슨 중 '${newStatus}' 상태로 변경할 대상이 없습니다.`);
        return;
      }
      try {
        await Promise.all(itemsToUpdate.map(t => {
          if (!t.id) return Promise.resolve();
          useTicketStore.getState().updateTicketStatus(t.id, newStatus);
          return updateTicketStatus(t.id, newStatus);
        }));
        setSelectedTickets(new Set());
      } catch (err) {
        console.error(err);
        alert('일괄 상태 변경 중 오류가 발생했습니다.');
      }
    };

    if (regressingItems.length > 0) {
      const regressingNames = regressingItems.map(t => `${t.member_name}(현재: ${t.status})`).slice(0, 3).join(', ');
      const extraCount = regressingItems.length > 3 ? ` 외 ${regressingItems.length - 3}건` : '';

      setConfirmModal({
        isOpen: true,
        title: '상태 되돌리기 주의',
        description: `선택된 레슨 중 이미 진행/완료된 항목(${regressingNames}${extraCount})이 포함되어 있습니다. 해당 레슨을 이전 단계(${newStatus})로 되돌리시겠습니까?`,
        confirmText: '모두 변경',
        confirmColor: 'emerald',
        onConfirm: () => doUpdate(selectedList)
      });
    } else {
      await doUpdate(selectedList);
    }
  };

  const handleBulkDelete = () => {
    if (selectedTickets.size === 0) return;
    setConfirmModal({
      isOpen: true,
      title: '일괄 예약 삭제',
      description: `선택한 ${selectedTickets.size}개의 레슨 예약을 정말로 삭제하시겠습니까? (삭제된 데이터는 복구할 수 없습니다)`,
      confirmText: '선택 삭제',
      confirmColor: 'red',
      onConfirm: async () => {
        try {
          const idsToDelete = Array.from(selectedTickets).filter(Boolean);
          idsToDelete.forEach(id => useTicketStore.getState().removeTicket(id));
          await Promise.all(idsToDelete.map(async id => {
            await deleteTicket(id);
            try { await removeEventFromDB(id); } catch (e) {}
          }));
          setSelectedTickets(new Set());
        } catch (err) {
          console.error(err);
          alert('일괄 삭제 중 오류가 발생했습니다.');
        }
      }
    });
  };

  return (
    <div className="flex flex-col h-full space-y-4 animate-fade-in">
      {/* Top Header & Date Filter */}
      <div 
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ height: '87.125px', marginBottom: '5px', marginTop: '-5px' }}
      >
        <div className="flex items-center justify-between sm:justify-start gap-3 w-full sm:w-auto">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">실시간 레슨 예약 현황</h1>
            <p className="text-xs text-gray-400 mt-0.5">회원의 예약을 승인/확정하고 스케줄을 관리합니다</p>
          </div>

          <button
            onClick={() => setIsQuickBookingOpen(true)}
            className="px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold rounded-xl text-xs transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.3)] shrink-0"
          >
            <Zap className="w-4 h-4 fill-black" />
            <span>간편 레슨 예약</span>
          </button>
        </div>

        {/* Date Filter Buttons (Placed above KPI cards as requested) */}
        <div className="flex bg-black/40 p-1 rounded-xl border border-white/10 w-full sm:w-auto">
          <button
            onClick={() => setDateFilter('')}
            className={clsx("flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center", !dateFilter ? "bg-emerald-500 text-black font-bold" : "text-gray-400 hover:text-white")}
          >
            전체 기간
          </button>
          <button
            onClick={() => setDateFilter('day')}
            className={clsx("flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center", dateFilter === 'day' ? "bg-emerald-500 text-black font-bold" : "text-gray-400 hover:text-white")}
          >
            오늘
          </button>
          <button
            onClick={() => setDateFilter('week')}
            className={clsx("flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center", dateFilter === 'week' ? "bg-emerald-500 text-black font-bold" : "text-gray-400 hover:text-white")}
          >
            이번주
          </button>
          <button
            onClick={() => setDateFilter('month')}
            className={clsx("flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-center", dateFilter === 'month' ? "bg-emerald-500 text-black font-bold" : "text-gray-400 hover:text-white")}
          >
            이번달
          </button>
        </div>
      </div>

      {/* Summary KPI Cards - Single Row (4 Columns) */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
        <button
          onClick={() => setStatusFilter('')}
          className={clsx(
            "p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-left transition-all relative overflow-hidden",
            statusFilter === '' 
              ? "bg-emerald-500/10 border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.15)]" 
              : "bg-apple-gray/50 border-apple-border hover:bg-white/5"
          )}
        >
          <p className="text-[10px] sm:text-xs text-gray-400 font-bold truncate">전체 예약</p>
          <p className="text-base sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{dateFilteredTickets.length}<span className="text-[10px] sm:text-xs text-gray-500 ml-0.5 font-normal">건</span></p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === '예약대기' ? '' : '예약대기')}
          className={clsx(
            "p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-left transition-all relative overflow-hidden",
            statusFilter === '예약대기' 
              ? "bg-amber-500/20 border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.2)]" 
              : "bg-amber-950/20 border-amber-500/30 hover:bg-amber-500/10"
          )}
        >
          <div className="flex justify-between items-center">
            <p className="text-[10px] sm:text-xs text-amber-400 font-bold truncate">접수 대기</p>
            <Clock className="w-3 h-3 sm:w-4 sm:h-4 text-amber-400 hidden sm:block" />
          </div>
          <p className="text-base sm:text-2xl font-bold text-amber-300 mt-0.5 sm:mt-1">{pendingAssign}<span className="text-[10px] sm:text-xs text-amber-500/70 ml-0.5 font-normal">건</span></p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === '예약확정' ? '' : '예약확정')}
          className={clsx(
            "p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-left transition-all relative overflow-hidden",
            statusFilter === '예약확정' 
              ? "bg-emerald-500/20 border-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.2)]" 
              : "bg-emerald-950/20 border-emerald-500/30 hover:bg-emerald-500/10"
          )}
        >
          <div className="flex justify-between items-center">
            <p className="text-[10px] sm:text-xs text-emerald-400 font-bold truncate">접수 확정</p>
            <CheckCircle className="w-3 h-3 sm:w-4 sm:h-4 text-emerald-400 hidden sm:block" />
          </div>
          <p className="text-base sm:text-2xl font-bold text-emerald-300 mt-0.5 sm:mt-1">{inProgress}<span className="text-[10px] sm:text-xs text-emerald-500/70 ml-0.5 font-normal">건</span></p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === '레슨완료' ? '' : '레슨완료')}
          className={clsx(
            "p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-left transition-all relative overflow-hidden",
            statusFilter === '레슨완료' 
              ? "bg-blue-500/20 border-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.2)]" 
              : "bg-blue-950/20 border-blue-500/30 hover:bg-blue-500/10"
          )}
        >
          <div className="flex justify-between items-center">
            <p className="text-[10px] sm:text-xs text-blue-400 font-bold truncate">레슨 완료</p>
            <Calendar className="w-3 h-3 sm:w-4 sm:h-4 text-blue-400 hidden sm:block" />
          </div>
          <p className="text-base sm:text-2xl font-bold text-blue-300 mt-0.5 sm:mt-1">{completed}<span className="text-[10px] sm:text-xs text-blue-500/70 ml-0.5 font-normal">건</span></p>
        </button>
      </div>

      {/* Control Toolbar */}
      <div className="glass-panel p-3 rounded-2xl border border-white/25 flex flex-col sm:flex-row gap-2.5 items-center justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="회원 이름 / 연락처 검색..."
            className="w-full pl-9 pr-3 py-1.5 bg-black/40 border border-white/20 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
          />
        </div>

        {/* Bulk Action Controls */}
        {selectedTickets.size > 0 && (
          <div className="flex items-center gap-1.5 bg-emerald-950/50 px-3 py-1.5 rounded-xl border border-emerald-500/40 animate-fade-in w-full sm:w-auto justify-between sm:justify-start">
            <span className="text-xs text-emerald-300 font-bold">{selectedTickets.size}개 선택</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleBulkStatusChange('예약확정')}
                className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-bold rounded-lg transition-colors"
              >
                확정
              </button>
              <button
                onClick={() => handleBulkStatusChange('레슨완료')}
                className="px-2.5 py-1 bg-blue-500 hover:bg-blue-400 text-white text-[11px] font-bold rounded-lg transition-colors"
              >
                완료
              </button>
              <button
                onClick={() => handleBulkStatusChange('노쇼')}
                className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold rounded-lg transition-colors"
              >
                노쇼
              </button>
              <button
                onClick={handleBulkDelete}
                className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 text-[11px] font-bold rounded-lg transition-colors"
              >
                삭제
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Table Area - Optimized for Mobile */}
      <div className="glass-panel rounded-2xl border border-white/25 overflow-hidden flex-1 flex flex-col">
        <div className="overflow-x-auto custom-scrollbar flex-1">
          <table className="w-full text-left border-collapse min-w-[340px]">
            <thead>
              <tr className="bg-white/10 border-b border-white/20 text-[9px] sm:text-[10px] font-bold text-gray-300 uppercase tracking-wider whitespace-nowrap">
                <th className="py-2 px-1 sm:px-2 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={paginatedTickets.length > 0 && selectedTickets.size === paginatedTickets.length}
                    onChange={toggleSelectAll}
                    className="rounded border-gray-600 bg-gray-700 text-emerald-500 focus:ring-emerald-500 cursor-pointer align-middle scale-90"
                  />
                </th>
                <th className="p-2 text-center cursor-pointer hover:text-white" onClick={() => handleSort('member_name')}>
                  회원정보 {getSortIcon('member_name')}
                </th>
                <th className="p-2 text-center cursor-pointer hover:text-white" onClick={() => handleSort('reservation_time')}>
                  예약일시 {getSortIcon('reservation_time')}
                </th>
                <th className="p-2 text-center">상태</th>
                <th className="p-2 text-center">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {paginatedTickets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-gray-500">
                    조회된 레슨 예약 내역이 없습니다.
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((ticket, idx) => {
                  const isSelected = selectedTickets.has(ticket.id!);

                  return (
                    <tr 
                      key={ticket.id ? `${ticket.id}_${idx}` : `ticket_${idx}`} 
                      className={clsx("hover:bg-white/5 transition-colors", isSelected && "bg-emerald-500/10")}
                    >
                      <td className="py-2 pl-3.5 pr-1.5 sm:pl-4 sm:pr-2 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectTicket(ticket.id!)}
                          className="rounded border-gray-600 bg-gray-700 text-emerald-500 focus:ring-emerald-500 cursor-pointer align-middle"
                        />
                      </td>
                      <td className="p-1.5 sm:p-2.5 font-bold text-white text-center">
                        <div className="text-xs sm:text-sm font-bold text-white truncate max-w-[100px] sm:max-w-none text-center">{ticket.member_name}</div>
                        <div className="text-[10px] text-gray-400 font-mono font-normal text-center">{ticket.phone_number}</div>
                      </td>
                      <td className="p-1.5 sm:p-2.5 text-center font-mono text-gray-300 text-[11px] sm:text-xs">
                        {ticket.reservation_time ? safeFormat(ticket.reservation_time, 'MM.dd HH:mm') : '미지정'}
                      </td>
                      <td className="p-1.5 sm:p-2.5 text-center">
                        <span className={clsx("px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border inline-block whitespace-nowrap", {
                          'bg-amber-500/20 text-amber-300 border-amber-500/30': ticket.status === '예약대기',
                          'bg-emerald-500/20 text-emerald-300 border-emerald-500/30': ticket.status === '예약확정',
                          'bg-blue-500/20 text-blue-300 border-blue-500/30': ticket.status === '레슨완료',
                          'bg-purple-500/20 text-purple-300 border-purple-500/30': ticket.status === '노쇼',
                          'bg-red-500/20 text-red-300 border-red-500/30': ticket.status === '예약취소'
                        })}>
                          {ticket.status === '예약대기' ? '접수대기' : ticket.status === '예약확정' ? '접수확정' : ticket.status}
                        </span>
                      </td>
                      <td className="p-1.5 sm:p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => setModalTicket(ticket)}
                            className="p-1 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors"
                            title="상세 메모 및 시간조정"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {ticket.status !== '레슨완료' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmModal({
                                  isOpen: true,
                                  title: '노쇼 처리 확인',
                                  description: `'${ticket.member_name}' 회원의 예약을 '노쇼' 상태로 변경하시겠습니까?`,
                                  confirmText: '노쇼 처리',
                                  confirmColor: 'purple',
                                  onConfirm: async () => {
                                    if (!ticket.id) return;
                                    try {
                                      useTicketStore.getState().updateTicketStatus(ticket.id, '노쇼');
                                      await updateTicketStatus(ticket.id, '노쇼');
                                    } catch (err) {
                                      console.error(err);
                                      alert('노쇼 처리 중 오류가 발생했습니다.');
                                    }
                                  }
                                });
                              }}
                              className={clsx(
                                "p-1 rounded-lg transition-colors",
                                ticket.status === '노쇼' ? "bg-purple-500/30 text-purple-300 cursor-default" : "hover:bg-purple-500/20 text-purple-400 hover:text-purple-300"
                              )}
                              title="노쇼 처리"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmModal({
                                isOpen: true,
                                title: '예약 삭제 확인',
                                description: `'${ticket.member_name}' 회원의 예약을 정말로 삭제하시겠습니까? (삭제 후 복구 불가능)`,
                                confirmText: '삭제하기',
                                confirmColor: 'red',
                                onConfirm: async () => {
                                  if (!ticket.id) return;
                                  try {
                                    useTicketStore.getState().removeTicket(ticket.id);
                                    await deleteTicket(ticket.id);
                                    try { await removeEventFromDB(ticket.id); } catch (e) {}
                                  } catch (err) {
                                    console.error(err);
                                    alert('삭제 처리 중 오류가 발생했습니다.');
                                  }
                                }
                              });
                            }}
                            className="p-1 hover:bg-red-500/20 rounded-lg text-gray-400 hover:text-red-400 transition-colors"
                            title="삭제"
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

        {/* Minimized Pagination Footer for Smartphone Optimization */}
        <div className="px-3 py-1.5 border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400 shrink-0">
          <div>전체 {filteredTickets.length}건 중 {paginatedTickets.length}건</div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className="p-1 bg-white/5 rounded-md disabled:opacity-30 hover:bg-white/10"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-white text-[11px]">{currentPage}/{totalPages}</span>
            <button
              onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-1 bg-white/5 rounded-md disabled:opacity-30 hover:bg-white/10"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {modalTicket && (
        <TicketDetailModal ticket={modalTicket} onClose={() => setModalTicket(null)} />
      )}

      <QuickBookingModal
        isOpen={isQuickBookingOpen}
        onClose={() => setIsQuickBookingOpen(false)}
      />

      {confirmModal?.isOpen && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center z-[150] p-4">
          <div className="glass-panel w-full max-w-sm p-6 flex flex-col items-center text-center animate-fade-in border border-white/20 rounded-3xl shadow-2xl">
            <div className={clsx(
              "w-12 h-12 rounded-full flex items-center justify-center mb-3",
              confirmModal.confirmColor === 'red' && "bg-red-500/20 text-red-400",
              confirmModal.confirmColor === 'purple' && "bg-purple-500/20 text-purple-400",
              confirmModal.confirmColor === 'emerald' && "bg-emerald-500/20 text-emerald-400",
              (!confirmModal.confirmColor || confirmModal.confirmColor === 'blue') && "bg-blue-500/20 text-blue-400"
            )}>
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-2">{confirmModal.title}</h3>
            <p className="text-xs text-gray-300 whitespace-pre-line mb-6 leading-relaxed">{confirmModal.description}</p>
            <div className="flex gap-2.5 w-full">
              <button 
                type="button"
                onClick={() => setConfirmModal(null)}
                className="flex-1 px-4 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-bold rounded-xl transition-colors"
              >
                취소
              </button>
              <button 
                type="button"
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  await fn();
                }}
                className={clsx(
                  "flex-1 px-4 py-2.5 text-white text-xs font-bold rounded-xl transition-colors shadow-lg",
                  confirmModal.confirmColor === 'red' && "bg-red-500 hover:bg-red-600 shadow-red-500/30",
                  confirmModal.confirmColor === 'purple' && "bg-purple-600 hover:bg-purple-500 shadow-purple-500/30",
                  confirmModal.confirmColor === 'emerald' && "bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/30",
                  (!confirmModal.confirmColor || confirmModal.confirmColor === 'blue') && "bg-blue-500 hover:bg-blue-400 shadow-blue-500/30"
                )}
              >
                {confirmModal.confirmText || '확인'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
