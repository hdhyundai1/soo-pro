import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc, updateDoc, query, where } from 'firebase/firestore';
import cron from 'node-cron';

const app = express();
app.use(cors());
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json());

// Firebase FireStore initialization helper
let db: any = null;
function getDb(): any {
  if (!db) {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    let app;
    let databaseId = '';
    
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      databaseId = config.firestoreDatabaseId;
      const firebaseConfig = {
        projectId: config.projectId,
        appId: config.appId,
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        storageBucket: config.storageBucket,
        messagingSenderId: config.messagingSenderId,
      };
      if (getApps().length === 0) {
        app = initializeApp(firebaseConfig);
      } else {
        app = getApp();
      }
    } else {
      const fallbackConfig = {
        projectId: "enhanced-tokenizer-wd2jw",
        appId: "1:482301380709:web:af5f8cad74ff0873471e8c",
        apiKey: "AIzaSyC_fQq_qdlXbJ8BwBY1Zqq4Ljq2r_eJZmQ",
        authDomain: "enhanced-tokenizer-wd2jw.firebaseapp.com",
        storageBucket: "enhanced-tokenizer-wd2jw.firebasestorage.app",
        messagingSenderId: "482301380709"
      };
      databaseId = "ai-studio-masterspecai-e22969bb-3c6a-42e5-a094-d4bb0566063a";
      if (getApps().length === 0) {
        app = initializeApp(fallbackConfig);
      } else {
        app = getApp();
      }
    }
    
    db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
  return db;
}

// Telegram notification helper logic
async function sendTelegramNotification({ ticket, telegram_chat_id, type = 'NEW_TICKET', counselor_name }: any) {
  console.log('[notify-telegram] Sending notification for member:', ticket?.worker_name || ticket?.member_name, 'chat_id:', telegram_chat_id, 'type:', type);
  
  const firestore = getDb();
  const telegramConfigDoc = await getDoc(doc(firestore, 'settings', 'telegram_config'));
  
  let botToken = process.env.TELEGRAM_BOT_TOKEN;
  let groupChatId = null;
  
  if (telegramConfigDoc.exists()) {
    const configData = telegramConfigDoc.data();
    if (configData.bot_token) {
      botToken = configData.bot_token;
    }
    if (configData.group_chat_id) {
      groupChatId = configData.group_chat_id;
    }
  }
  
  let title = '🚨 <b>신규 레슨 예약 접수 알림</b>';
  if (type === 'ASSIGNED') {
    title = '✅ <b>레슨 예약 배정 알림</b> (담당 프로 배정 완료)';
  } else if (type === 'REMINDER') {
    title = '⏰ <b>레슨 예약 30분 전 알림</b>';
  }

  const escapeHtml = (text: any) => {
    if (!text) return '';
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  };

  const formatDate = (dateString: string | undefined | null) => {
    if (!dateString) return '미지정';
    const parsed = new Date(dateString);
    if (isNaN(parsed.getTime())) return '미지정 (유효하지 않은 날짜)';
    return parsed.toLocaleString('ko-KR');
  };

  const message = `
${title}
─────────────────
👤 <b>성함:</b> ${escapeHtml(ticket.member_name || ticket.worker_name)}
📞 <b>연락처:</b> ${escapeHtml(ticket.phone_number || '-')}
${type === 'ASSIGNED' ? `👨‍💼 <b>담당 프로:</b> ${escapeHtml(counselor_name || ticket.counselor_name || ticket.instructor_id)}\n` : ''}🔖 <b>레슨 프로그램:</b> ${escapeHtml(ticket.category)}

🕒 <b>예약 일시:</b> ${formatDate(ticket.reservation_time)}
`;

  const targetChatIds = new Set<string>();
  if (telegram_chat_id) {
    targetChatIds.add(String(telegram_chat_id).trim());
  }
  if (groupChatId) {
    targetChatIds.add(String(groupChatId).trim());
  }
  
  try {
    const counselorsRef = collection(firestore, 'counselors');
    const counselorsSnap = await getDocs(counselorsRef);
    counselorsSnap.forEach(doc => {
      const data = doc.data();
      if (data.id && String(data.id).toLowerCase().startsWith('admin')) {
        if (data.telegram_chat_id) {
          targetChatIds.add(String(data.telegram_chat_id).trim());
        }
      }
    });
  } catch (err) {
    console.error('Failed to fetch managers for telegram notification:', err);
  }
  
  if (botToken && targetChatIds.size > 0) {
    const sendPromises = Array.from(targetChatIds).map(async (chatId) => {
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: message,
            parse_mode: 'HTML'
          })
        });
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          console.error(`Failed to send Telegram message to ${chatId}: Status ${response.status} - ${JSON.stringify(errorData)}`);
        }
      } catch (err) {
        console.error(`Error sending to Telegram chat ID ${chatId}:`, err);
      }
    });
    
    await Promise.all(sendPromises);
  }
}

// Scheduled automatic reminder for upcoming counseling sessions (every minute)
cron.schedule('* * * * *', async () => {
  try {
    const firestore = getDb();
    
    // Find tickets that are '배정완료' or '예약확정' and haven't sent a reminder yet
    const q = query(
      collection(firestore, 'counseling_tickets'),
      where('status', 'in', ['배정완료', '예약확정'])
    );
    
    const snapshot = await getDocs(q);
    const now = Date.now();
    const THIRTY_MINUTES = 30 * 60 * 1000;
    
    for (const ticketDoc of snapshot.docs) {
      const ticket = ticketDoc.data();
      
      // Skip if already sent
      if (ticket.reminder_sent) continue;
      
      if (ticket.reservation_time) {
        const resTime = new Date(ticket.reservation_time).getTime();
        const timeDiff = resTime - now;
        
        if (timeDiff <= THIRTY_MINUTES && timeDiff > -10 * 60 * 1000) {
          console.log(`Sending 30-min reminder for ticket ${ticketDoc.id}`);
          
          let counselorChatId = undefined;
          if (ticket.counselor_id || ticket.instructor_id) {
            const counselorDoc = await getDoc(doc(firestore, 'counselors', ticket.counselor_id || ticket.instructor_id));
            if (counselorDoc.exists()) {
              counselorChatId = counselorDoc.data().telegram_chat_id;
            }
          }

          try {
            await sendTelegramNotification({
              ticket: ticket,
              telegram_chat_id: counselorChatId,
              type: 'REMINDER'
            });
            
            await updateDoc(doc(firestore, 'counseling_tickets', ticketDoc.id), {
              reminder_sent: true
            });
          } catch (err) {
            console.error(`Failed to send reminder for ticket ${ticketDoc.id}:`, err);
          }
        }
      }
    }
  } catch (err) {
    console.error('Error in scheduled counseling reminder:', err);
  }
});

app.post('/api/notify-telegram', async (req, res) => {
  try {
    const { ticket, telegram_chat_id, type = 'NEW_TICKET', counselor_name } = req.body;
    await sendTelegramNotification({ ticket, telegram_chat_id, type, counselor_name });
    res.json({ success: true });
  } catch (error: any) {
    console.error('Telegram Notification Error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/test-telegram', async (req, res) => {
  try {
    const { bot_token, group_chat_id } = req.body;
    
    const token = bot_token || process.env.TELEGRAM_BOT_TOKEN;
    const chatId = group_chat_id;
    
    if (!token) {
      return res.status(400).json({ error: '텔레그램 봇 토큰(TELEGRAM_BOT_TOKEN)이 설정되지 않았습니다.' });
    }
    if (!chatId) {
      return res.status(400).json({ error: '텔레그램 Chat ID가 설정되지 않았습니다.' });
    }
    
    const message = `🔔 <b>골프 레슨 예약 시스템</b>\n\n텔레그램 알림 테스트 성공!\n현재 텔레그램 연동이 정상적으로 완료되었습니다.`;
    
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML'
      })
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      if (errorData.description === 'Bad Request: chat not found') {
        throw new Error('채팅방을 찾을 수 없습니다 (chat not found). 봇에게 먼저 메시지(/start)를 보냈는지 확인하시거나, 단체방에 봇이 초대되어 있는지 확인해주세요.');
      }
      if (errorData.description === 'Not Found' || response.status === 404 || response.status === 401) { throw new Error('텔레그램 봇 토큰(Bot Token)이 올바르지 않거나 봇을 찾을 수 없습니다.'); } throw new Error(errorData.description || `Telegram API responded with status ${response.status}`);
    }
    
    res.json({ success: true });
  } catch (error: any) {
    console.error('Test Telegram Error:', error);
    res.status(500).json({ error: error.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
