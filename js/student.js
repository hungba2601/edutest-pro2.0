
/**
 * Phục hồi định dạng nhiều dòng, thụt lề, xuống dòng cho câu hỏi tự luận
 */
function restoreMultilineFormatting(str) {
  if (!str) return "";
  let s = String(str);

  // Chuẩn hóa \r\n thành \n
  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Tách a. b. c. d. hoặc a) b) c) d) sau dấu chấm / dấu câu / dấu ngoặc nếu chưa có xuống dòng
  s = s.replace(/([.?!;:]|\))[ \t\u00A0]+([a-dA-D][\.\)])[ \t\u00A0]+/g, "$1\n$2 ");

  // Tách gạch đầu dòng - hoặc – hoặc — sau dấu chấm / dấu câu nếu chưa có xuống dòng
  s = s.replace(/([.?!;:]|\))[ \t\u00A0]+([-–—])[ \t\u00A0]+/g, "$1\n$2 ");

  // Tách dấu + hoặc * hoặc ý 1, ý 2 sau dấu câu nếu chưa có xuống dòng
  s = s.replace(/([.?!;:]|\))[ \t\u00A0]+([+*])[ \t\u00A0]+/g, "$1\n$2 ");
  s = s.replace(/([.?!;:]|\))[ \t\u00A0]+((?:Ý|ý)\s*\d+[\.:])[ \t\u00A0]*/g, "$1\n$2 ");

  // Xóa khoảng trắng thụt lề ở đầu mỗi dòng để các dòng luôn thẳng hàng sát lề trái
  s = s.split('\n').map(line => line.trimStart()).join('\n');

  // Rút gọn các dòng trống liên tiếp thành tối đa 1 dòng trống
  s = s.replace(/\n{3,}/g, "\n\n");

  return s.trim();
}

/**
 * Render nội dung câu hỏi tự luận kèm hình ảnh minh họa đúng vị trí mong muốn cho Học Sinh
 */
function renderEssayContentWithImage(noiDung, hinhAnh, viTriHinhAnh = "auto", qId = 1, options = {}) {
  try {
    const cleanText = typeof restoreMultilineFormatting === "function" 
      ? restoreMultilineFormatting(noiDung || "") 
      : String(noiDung || "").trim();
    const clickHandler = options.lightboxHandler || "window.openStudentImageModal && window.openStudentImageModal(this.src, 'Hình minh họa Câu " + qId + " (Tự luận)')";
    const escapeFn = typeof escapeHtml === "function" ? escapeHtml : (s => s);

    if (!hinhAnh) {
      return `<div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55;">${escapeFn(cleanText)}</div>`;
    }

    const imageCardHtml = `
      <div class="essay-inline-image-box" style="text-align: center; margin: 0.65rem 0; background: #f8fafc; border-radius: 8px; padding: 6px; border: 1.5px solid #e2e8f0;">
        <img src="${hinhAnh}" alt="Hình minh họa câu ${qId}" style="max-height: 380px; max-width: 100%; border-radius: 6px; object-fit: contain; cursor: zoom-in;" onclick="${clickHandler}" title="Bấm vào để xem ảnh lớn hơn">
      </div>
    `;

    // 1. Thẻ [HÌNH_ẢNH] / [ANH] / [HINH_ANH] / {{HINH_ANH}}
    const tagRegex = /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]|\{\{(?:HÌNH_ẢNH|HINH_ANH|ANH|image)\}\}/i;
    if (tagRegex.test(cleanText)) {
      if (viTriHinhAnh === "bottom") {
        const textWithoutTag = cleanText.replace(tagRegex, "").trim();
        return `
          <div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-bottom: 0.35rem;">${escapeFn(textWithoutTag)}</div>
          ${imageCardHtml}
        `;
      }
      if (viTriHinhAnh === "after_first_line") {
        const textWithoutTag = cleanText.replace(tagRegex, "").trim();
        const lines = textWithoutTag.split("\n").filter(l => l.trim().length > 0);
        if (lines.length >= 2) {
          const firstLine = lines[0];
          const restLines = lines.slice(1).join("\n");
          return `
            <div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-bottom: 0.35rem;">${escapeFn(firstLine)}</div>
            ${imageCardHtml}
            <div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-top: 0.35rem;">${escapeFn(restLines)}</div>
          `;
        }
      }
      const parts = cleanText.split(tagRegex);
      const beforeText = (parts[0] || "").trim();
      const afterText = (parts.slice(1).join("\n") || "").trim();

      return `
        ${beforeText ? `<div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-bottom: 0.35rem;">${escapeFn(beforeText)}</div>` : ''}
        ${imageCardHtml}
        ${afterText ? `<div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-top: 0.35rem;">${escapeFn(afterText)}</div>` : ''}
      `;
    }

    // 2. Tự động (auto) hoặc sau dòng mở đầu (after_first_line)
    const lines = cleanText.split("\n").filter(l => l.trim().length > 0);
    const isAfterFirst = viTriHinhAnh === "after_first_line" || viTriHinhAnh === "auto" || !viTriHinhAnh;
    if (isAfterFirst && lines.length >= 2) {
      const firstLine = lines[0];
      const restLines = lines.slice(1).join("\n");
      return `
        <div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-bottom: 0.35rem;">${escapeFn(firstLine)}</div>
        ${imageCardHtml}
        <div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-top: 0.35rem;">${escapeFn(restLines)}</div>
      `;
    }

    // 3. Mặc định ở cuối đề bài
    return `
      <div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55; margin-bottom: 0.35rem;">${escapeFn(cleanText)}</div>
      ${imageCardHtml}
    `;
  } catch (err) {
    console.error("Lỗi render nội dung câu tự luận:", err);
    const escapeFn = typeof escapeHtml === "function" ? escapeHtml : (s => s);
    return `<div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55;">${escapeFn(noiDung || '')}</div>` +
      (hinhAnh ? `<div style="text-align: center; margin: 0.65rem 0;"><img src="${hinhAnh}" style="max-height: 380px; max-width: 100%;"></div>` : '');
  }
}


/**
 * Mở modal phóng to hình ảnh minh họa cho học sinh (Lightbox)
 */
window.openStudentImageModal = function(imgSrc, titleText = "Hình ảnh minh họa") {
  if (!imgSrc) return;
  let modal = document.getElementById("studentImageLightboxModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "studentImageLightboxModal";
    modal.style.cssText = "display: none; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(15, 23, 42, 0.88); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); z-index: 9999999; align-items: center; justify-content: center; padding: 1.25rem; box-sizing: border-box; cursor: zoom-out;";
    modal.innerHTML = `
      <div style="position: relative; max-width: 95vw; max-height: 95vh; display: flex; flex-direction: column; align-items: center; cursor: default;" onclick="event.stopPropagation();">
        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; margin-bottom: 0.5rem; color: #ffffff;">
          <span id="studentLightboxTitle" style="font-weight: 700; font-size: 0.95rem;">${escapeHtml(titleText)}</span>
          <button type="button" id="btnCloseStudentLightbox" style="background: rgba(255,255,255,0.2); border: none; color: #ffffff; width: 34px; height: 34px; border-radius: 50%; font-size: 1.25rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background 0.2s;">✕</button>
        </div>
        <img id="studentLightboxImg" src="" alt="Hình ảnh minh họa" style="max-width: 100%; max-height: 85vh; border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); object-fit: contain; background: #ffffff;">
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener("click", () => { modal.style.display = "none"; });
    const btnClose = modal.querySelector("#btnCloseStudentLightbox");
    if (btnClose) btnClose.addEventListener("click", () => { modal.style.display = "none"; });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.style.display === "flex") {
        modal.style.display = "none";
      }
    });
  }

  const titleEl = modal.querySelector("#studentLightboxTitle");
  if (titleEl) titleEl.textContent = titleText;
  const imgEl = modal.querySelector("#studentLightboxImg");
  if (imgEl) imgEl.src = imgSrc;
  modal.style.display = "flex";
};

/**
 * ============================================================================
 * STUDENT DASHBOARD & EXAM ROOM LOGIC - EDUTEST PRO 2.0
 * ============================================================================
 */

// Lấy API_URL động (hỗ trợ học sinh kết nối đúng máy chủ Google Sheets của từng giáo viên qua link bài thi ?server=... hoặc cấu hình)
const DEFAULT_GAS_API_URL = "https://script.google.com/macros/s/AKfycbw0WKZ9KjlMud7nEof6Kwqe6XYDRDeht4gHWVH_WsS2h48j_dzSvriiT9I4RT9t6zIG/exec";
const urlParams = (typeof window !== "undefined" && window.location) ? new URLSearchParams(window.location.search) : null;
const serverFromUrl = urlParams ? urlParams.get("server") : null;
if (serverFromUrl) {
  try {
    localStorage.setItem("student_gas_api_url", serverFromUrl);
  } catch (e) {}
}

const API_URL = serverFromUrl || 
  (typeof localStorage !== "undefined" ? localStorage.getItem("student_gas_api_url") : null) || 
  DEFAULT_GAS_API_URL;

// ============================================================================
// HỆ THỐNG THÔNG BÁO TOAST
// ============================================================================
function showToast(title, message, type = "info", duration = 4000) {
  let toastContainer = document.getElementById("toast-container");
  if (!toastContainer) {
    toastContainer = document.createElement("div");
    toastContainer.id = "toast-container";
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  
  let iconSvg = "";
  if (type === "success") {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
  } else if (type === "error") {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
  } else {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
  }

  toast.innerHTML = `
    ${iconSvg}
    <div class="toast-content">
      <div class="toast-title">${title}</div>
      <div class="toast-desc">${message}</div>
    </div>
  `;

  toastContainer.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));

  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 400);
  }, duration);
}

function escapeHtml(text) {
  if (!text) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Trạng thái cục bộ thí sinh và bài thi
let currentStudent = null;
let availableExams = [];
let activeExam = null;
let examStartTime = null;
let timerInterval = null;
let remainingSeconds = 0;
let studentAnswers = {}; // Lưu trữ: { [qId]: "A" } hoặc { [qId]: { a: true, b: false, ... } }
let studentEssayAnswers = {}; // Lưu trữ: { [qId]: "bài làm tự luận..." }
let lastExamResult = null; // Kết quả chấm bài thi mới nhất

// ============================================================================
// HỆ THỐNG HIỆU ỨNG ÂM THANH TƯƠNG TÁC (WEB AUDIO API - PHÁT TỨC THÌ, SIÊU MƯỢT)
// ============================================================================
let examAudioCtx = null;
function getExamAudioContext() {
  if (!examAudioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      examAudioCtx = new AudioContextClass();
    }
  }
  if (examAudioCtx && examAudioCtx.state === "suspended") {
    examAudioCtx.resume().catch(() => {});
  }
  return examAudioCtx;
}

// 1. Âm thanh tương tác nhẹ nhàng khi học sinh chọn đáp án (tần số 620-880Hz, cực êm dịu)
function playOptionSelectSound() {
  try {
    const ctx = getExamAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.08);
  } catch (e) {
    // Bỏ qua nếu môi trường không cho phép audio
  }
}

// 2. Âm thanh chúc mừng hân hoan khi nộp bài thành công (kéo dài ~2 giây)
function playExamSuccessFanfare() {
  try {
    const ctx = getExamAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Giai điệu hợp âm C Major arpeggio + chuông chúc mừng ngân vang kéo dài đúng 2 giây
    const notes = [
      { freq: 523.25, time: 0.00, dur: 0.35, gain: 0.16 }, // C5
      { freq: 659.25, time: 0.16, dur: 0.35, gain: 0.16 }, // E5
      { freq: 783.99, time: 0.32, dur: 0.45, gain: 0.18 }, // G5
      { freq: 1046.50, time: 0.52, dur: 1.45, gain: 0.22 }, // C6 (ngân vang)
      { freq: 1318.51, time: 0.60, dur: 1.35, gain: 0.14 }  // E6 (hòa âm nốt cao lung linh)
    ];

    notes.forEach(n => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle"; // Âm sắc trong trẻo, ấm áp như chuông marimba
      osc.frequency.setValueAtTime(n.freq, now + n.time);

      const startT = now + n.time;
      const endT = startT + n.dur;

      gain.gain.setValueAtTime(0.0001, startT);
      gain.gain.linearRampToValueAtTime(n.gain, startT + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, endT);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startT);
      osc.stop(endT + 0.05);
    });
  } catch (e) {
    console.warn("Không thể phát âm thanh chúc mừng:", e);
  }
}

// ============================================================================
// 1. KHỞI TẠO & PHÂN QUYỀN HỌC SINH
// ============================================================================
window.addEventListener("DOMContentLoaded", () => {
  const rawUser = localStorage.getItem("currentUser");
  const role = localStorage.getItem("userRole");

  if (!rawUser || role !== "HS") {
    alert("Phiên đăng nhập không hợp lệ hoặc bạn không có quyền Học sinh.");
    const currentQuery = window.location.search || "";
    window.location.href = "index.html" + currentQuery;
    return;
  }

  currentStudent = JSON.parse(rawUser);
  if (currentStudent && currentStudent.ngaySinh) {
    currentStudent.ngaySinh = formatDob(currentStudent.ngaySinh);
  }

  // Hiển thị thông tin thí sinh lên Navbar và Profile Card
  document.getElementById("hsFullName").textContent = currentStudent.hoTen || currentStudent.username;
  document.getElementById("hsClassSchool").textContent = `Lớp: ${currentStudent.lop || "--"} | Trường: ${currentStudent.truong || "--"}`;

  document.getElementById("profileName").textContent = `Xin chào ${currentStudent.hoTen || "Thí sinh"}!`;
  document.getElementById("profileUsername").textContent = currentStudent.username || "--";
  document.getElementById("profileClass").textContent = currentStudent.lop || "--";
  document.getElementById("profileDob").textContent = formatDob(currentStudent.ngaySinh);
  document.getElementById("profileGender").textContent = currentStudent.gioiTinh || "--";
  document.getElementById("profileSchool").textContent = currentStudent.truong || "--";

  // Tải danh sách các bài thi mở cho lớp của học sinh
  loadAvailableExams();

  // Khởi tạo tính năng Thông tin cá nhân & Đổi mật khẩu cho Học sinh
  initStudentAccountDropdownAndModals();

  // Đăng xuất
  document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("currentUser");
    localStorage.removeItem("userRole");
    localStorage.removeItem("student_gas_api_url");
    localStorage.removeItem("student_gas_api_url");
    window.location.href = "index.html";
  });

  // Nút làm mới danh sách (Xóa sạch mọi cache cũ và đồng bộ lại từ Google Sheets)
  const btnRefresh = document.getElementById("btnRefreshStudentExams");
  if (btnRefresh) {
    btnRefresh.addEventListener("click", () => {
      btnRefresh.style.opacity = "0.6";
      btnRefresh.style.pointerEvents = "none";
      showToast("Đang đồng bộ...", "Đang kiểm tra kết quả và đề thi mới nhất từ Google Sheets...", "info", 1800);
      loadAvailableExams().finally(() => {
        btnRefresh.style.opacity = "";
        btnRefresh.style.pointerEvents = "";
      });
    });
  }

  // Nút quay về danh sách sau khi xem kết quả (Cập nhật tức thì trạng thái Đã thi / Đã ôn luyện không cần chờ load lại trang)
  const btnHome = document.getElementById("btnBackToHome");
  if (btnHome) {
    btnHome.addEventListener("click", () => {
      returnToStudentExamList();
    });
  }

  // Nút xem lại chi tiết bài làm & đáp án (Chế độ Ôn tập)
  const btnReview = document.getElementById("btnReviewExamDetail");
  if (btnReview) {
    btnReview.addEventListener("click", openExamReviewModal);
  }

  // Đóng modal xem lại
  const btnCloseModal = document.getElementById("btnCloseReviewModal");
  if (btnCloseModal) {
    btnCloseModal.addEventListener("click", closeExamReviewModal);
  }

  const btnCloseFooter = document.getElementById("btnCloseReviewFooter");
  if (btnCloseFooter) {
    btnCloseFooter.addEventListener("click", closeExamReviewModal);
  }

  const reviewModalBackdrop = document.getElementById("reviewExamModal");
  if (reviewModalBackdrop) {
    reviewModalBackdrop.addEventListener("click", (e) => {
      if (e.target === reviewModalBackdrop) {
        closeExamReviewModal();
      }
    });
  }

  // Nút bắn lại pháo hoa giấy màu trên màn hình kết quả thi (Khung h2) - Giới hạn tối đa 3 lần
  const btnReplayConfetti = document.getElementById("btnResultReplayConfetti");
  if (btnReplayConfetti) {
    updateReplayConfettiButtonUI();
    btnReplayConfetti.addEventListener("click", () => {
      if (confettiReplayRemaining <= 0) {
        showToast("Hết lượt bắn", "Bạn đã dùng hết 3 lượt bắn pháo hoa giấy!", "info", 2500);
        return;
      }
      confettiReplayRemaining--;
      updateReplayConfettiButtonUI();
      triggerSubmitCelebrationConfetti();
      if (confettiReplayRemaining === 0) {
        showToast("Pháo hoa 🎉", "Đã bắn pháo hoa lần cuối (3/3)!", "info", 2500);
      }
    });
  }

  // Khởi tạo điều khiển Bảng câu hỏi trên Mobile (Bottom Sheet Drawer)
  const btnTogglePalette = document.getElementById("btnToggleMobilePalette");
  const paletteCol = document.getElementById("examPaletteCol");
  const paletteBackdrop = document.getElementById("paletteBackdrop");
  const btnClosePalette = document.getElementById("btnCloseMobilePalette");

  if (btnTogglePalette) {
    btnTogglePalette.addEventListener("click", () => {
      if (paletteCol && paletteCol.classList.contains("is-open-mobile")) {
        closeMobilePalette();
      } else {
        openMobilePalette();
      }
    });
  }

  if (btnClosePalette) {
    btnClosePalette.addEventListener("click", closeMobilePalette);
  }

  if (paletteBackdrop) {
    paletteBackdrop.addEventListener("click", closeMobilePalette);
  }
});

function formatDob(raw) {
  if (!raw || raw === "--" || raw === "-") return "--";
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const dd = String(raw.getDate()).padStart(2, '0');
    const mm = String(raw.getMonth() + 1).padStart(2, '0');
    const yyyy = raw.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  let s = String(raw || "").trim();
  if (!s || s === "--" || s === "-") return "--";

  // Cắt bỏ phần giờ phút giây nếu có (VD: "16/11/2013 00:00:00" -> "16/11/2013")
  if (s.includes(" ")) {
    s = s.split(" ")[0].trim();
  }

  // Xử lý chuẩn ISO (VD: "2013-11-16T00:00:00.000Z")
  if (s.includes("T")) {
    const d = new Date(raw);
    if (!isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
    s = s.split("T")[0].trim();
  }

  // Định dạng YYYY-MM-DD -> DD/MM/YYYY
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s)) {
    const parts = s.split(/[-/.]/);
    const dd = parts[2].padStart(2, '0');
    const mm = parts[1].padStart(2, '0');
    const yyyy = parts[0];
    return `${dd}/${mm}/${yyyy}`;
  }

  // Định dạng DD/MM/YYYY chuẩn hóa padding (VD: 5/9/2013 -> 05/09/2013)
  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/.test(s)) {
    const parts = s.split(/[-/.]/);
    const dd = parts[0].padStart(2, '0');
    const mm = parts[1].padStart(2, '0');
    const yyyy = parts[2];
    return `${dd}/${mm}/${yyyy}`;
  }

  return s;
}

// ============================================================================
// HÀM QUẢN LÝ LỊCH SỬ NỘP BÀI CỦA HỌC SINH (CACHE CỤC BỘ & ĐỒNG BỘ VỚI SERVER)
// ============================================================================
function getLocalSubmittedExams(usernameHS) {
  try {
    const raw = localStorage.getItem("EduTest_SubmittedExams_" + (usernameHS || "").trim().toUpperCase());
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveLocalSubmittedExam(usernameHS, maDe, extraData) {
  try {
    const key = "EduTest_SubmittedExams_" + (usernameHS || "").trim().toUpperCase();
    const map = getLocalSubmittedExams(usernameHS);
    map[maDe] = {
      daLam: true,
      time: new Date().toLocaleString("vi-VN"),
      ...(extraData || {})
    };
    localStorage.setItem(key, JSON.stringify(map));
  } catch (e) {}
}

function removeLocalSubmittedExam(usernameHS, maDe) {
  try {
    const key = "EduTest_SubmittedExams_" + (usernameHS || "").trim().toUpperCase();
    const map = getLocalSubmittedExams(usernameHS);
    if (map && map[maDe]) {
      delete map[maDe];
      localStorage.setItem(key, JSON.stringify(map));
    }
  } catch (e) {}
}

/**
 * So sánh 2 mã tài khoản học sinh (chuẩn hóa trim, lowercase, bỏ số 0 ở đầu nếu có)
 */
function isSameStudentAccount(acc1, acc2) {
  if (!acc1 || !acc2) return false;
  const s1 = String(acc1).trim().toLowerCase();
  const s2 = String(acc2).trim().toLowerCase();
  if (s1 === s2) return true;
  return s1.replace(/^0+/, "") === s2.replace(/^0+/, "");
}

/**
 * Kiểm tra xem một đề thi là "Thi / Kiểm tra chính thức" hay "Ôn tập / Luyện tập"
 * Đảm bảo nhận diện chính xác 100% trong mọi trường hợp, ngay cả khi Google Sheets chưa cập nhật Apps Script.
 */
function isOfficialExamCheck(exam) {
  if (!exam) return false;

  // 1. Kiểm tra trực tiếp từ trường cheDoThi (do Backend trả về hoặc object đề thi đã có)
  if (exam.cheDoThi === "chinh_thuc" || exam.duLieuDe?.cheDoThi === "chinh_thuc") return true;
  if (exam.cheDoThi === "on_tap" || exam.duLieuDe?.cheDoThi === "on_tap") return false;

  // 2. Tra cứu cấu hình đã lưu trong localStorage (đồng bộ từ Bảng điều khiển Giáo viên)
  try {
    const examConfigMap = JSON.parse(localStorage.getItem("EduTest_AllExamsConfig") || "{}");
    const mCode = exam.maDe || exam.code;
    if (mCode && examConfigMap[mCode]) {
      const conf = examConfigMap[mCode];
      if (conf.cheDoThi === "chinh_thuc") return true;
      if (conf.cheDoThi === "on_tap") return false;
    }
  } catch (e) {}

  // 3. Tra cứu lịch sử bài đã làm của học sinh (nếu học sinh đã nộp đề này dưới dạng thi chính thức)
  try {
    const usernameHS = (typeof currentStudent !== "undefined" && currentStudent?.username) ? currentStudent.username : "";
    if (usernameHS && typeof getLocalSubmittedExams === "function") {
      const localMap = getLocalSubmittedExams(usernameHS);
      if (localMap && localMap[exam.maDe]?.cheDoThi) {
        if (localMap[exam.maDe].cheDoThi === "chinh_thuc") return true;
        if (localMap[exam.maDe].cheDoThi === "on_tap") return false;
      }
    }
  } catch (e) {}

  // 4. Nếu có cấu hình số lần vi phạm cảnh báo (chỉ đề thi chính thức mới có giám sát vi phạm)
  if (Number(exam.soLanViPhamChoPhep) > 0 || Number(exam.duLieuDe?.soLanViPhamChoPhep) > 0) {
    return true;
  }

  // 5. Nếu đề thi khóa xem bài (choXemLaiBai === false) -> chắc chắn 100% là thi chính thức
  if (exam.choXemLaiBai === false || exam.duLieuDe?.choXemLaiBai === false) {
    return true;
  }

  // 6. Nhận diện thông minh qua tên kỳ kiểm tra (tenKyThi)
  const title = (exam.tenKyThi || "").toUpperCase().trim();
  const isPracticeTitle = title.includes("ÔN TẬP") || title.includes("LUYỆN TẬP") || title.includes("BÀI TẬP") || title.includes("RÈN LUYỆN");
  if (isPracticeTitle) {
    return false;
  }

  const isOfficialTitle = title.includes("KIỂM TRA") || title.includes("THI GIỮA") || title.includes("THI CUỐI") || title.includes("HỌC KỲ") || title.includes("15 PHÚT") || title.includes("1 TIẾT") || title.includes("CHÍNH THỨC");
  if (isOfficialTitle) {
    return true;
  }

  return false;
}

/**
 * Kiểm tra xem đề thi có được phép xem lại bài làm & đáp án hay không
 */
function isReviewAllowedCheck(exam) {
  if (!exam) return false;

  // 1. Ưu tiên giá trị choXemLaiBai trực tiếp từ Google Sheets máy chủ
  if (exam.choXemLaiBai === true) return true;
  if (exam.choXemLaiBai === false) return false;
  if (exam.duLieuDe && exam.duLieuDe.choXemLaiBai !== undefined) {
    return exam.duLieuDe.choXemLaiBai !== false;
  }

  // 2. Tra cứu cấu hình đã lưu trong localStorage (đồng bộ từ Bảng điều khiển Giáo viên)
  try {
    const examConfigMap = JSON.parse(localStorage.getItem("EduTest_AllExamsConfig") || "{}");
    const mCode = exam.maDe || exam.code;
    if (mCode && examConfigMap[mCode] && examConfigMap[mCode].choXemLaiBai !== undefined) {
      return examConfigMap[mCode].choXemLaiBai !== false;
    }
  } catch (e) {}

  return true;
}

// ============================================================================
// 2. TẢI DANH SÁCH BÀI KIỂM TRA ĐANG MỞ
// ============================================================================

/**
 * Tự động bù đắp hình ảnh cho các phương án trắc nghiệm nếu Web App GAS chưa kịp cập nhật phiên bản mới
 */
async function autoPatchMissingExamImages(examList) {
  if (!Array.isArray(examList) || examList.length === 0) return;

  // Kiểm tra xem có đề nào cần bù đắp ảnh phương án hoặc ảnh câu hỏi không
  const needPatch = examList.some(exam => {
    return (exam.cauHoi || []).some(q => {
      return (q.luaChon || []).some(opt => !opt.hinhAnh && (!opt.noiDung || opt.noiDung.trim().length === 0));
    });
  });

  if (!needPatch) return;

  try {
    const fetchUrl = `${API_URL}?action=getTeacherExams&_t=${Date.now()}`;
    let resp = await fetch(fetchUrl);
    let data = null;
    if (resp.ok) {
      data = await resp.json();
    }
    if (!data || !data.success || !Array.isArray(data.exams)) {
      const postResp = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "getTeacherExams" })
      });
      if (postResp.ok) data = await postResp.json();
    }

    if (data && data.success && Array.isArray(data.exams)) {
      let hasPatched = false;
      examList.forEach(stExam => {
        const rawExam = data.exams.find(e => e.maDe === stExam.maDe);
        if (rawExam && rawExam.duLieuDe && Array.isArray(rawExam.duLieuDe.cauHoi)) {
          const rawQMap = {};
          rawExam.duLieuDe.cauHoi.forEach(rq => {
            if (rq.id) rawQMap[rq.id] = rq;
          });

          (stExam.cauHoi || []).forEach(stQ => {
            const rq = rawQMap[stQ.id];
            if (rq) {
              if (rq.hinhAnh && !stQ.hinhAnh) {
                stQ.hinhAnh = rq.hinhAnh;
                hasPatched = true;
              }
              if (rq.dapAnDung) {
                stQ._answerKey = rq.dapAnDung;
              }
              if (Array.isArray(rq.luaChon) && Array.isArray(stQ.luaChon)) {
                stQ.luaChon.forEach(stOpt => {
                  const rOpt = rq.luaChon.find(o => String(o.key).toUpperCase() === String(stOpt.key).toUpperCase());
                  if (rOpt && rOpt.hinhAnh && !stOpt.hinhAnh) {
                    stOpt.hinhAnh = rOpt.hinhAnh;
                    hasPatched = true;
                  }
                });
              }
              if (Array.isArray(rq.y) && Array.isArray(stQ.y)) {
                stQ.y.forEach(stSub => {
                  const rSub = rq.y.find(y => String(y.key).toUpperCase() === String(stSub.key).toUpperCase());
                  if (rSub && rSub.hinhAnh && !stSub.hinhAnh) {
                    stSub.hinhAnh = rSub.hinhAnh;
                    hasPatched = true;
                  }
                  if (rSub && rSub.dung !== undefined) {
                    stSub._isCorrect = rSub.dung;
                  }
                });
              }
            }
          });
        }
      });

      if (hasPatched) {
        // Cập nhật lại activeExam nếu học sinh đang trong phòng thi
        if (typeof activeExam !== "undefined" && activeExam && typeof renderStudentQuestionCards === "function") {
          const patchedActive = examList.find(e => e.maDe === activeExam.maDe);
          if (patchedActive && Array.isArray(activeExam.cauHoi)) {
            const pMap = {};
            (patchedActive.cauHoi || []).forEach(q => { pMap[q.id] = q; });
            activeExam.cauHoi.forEach(q => {
              const pq = pMap[q.id];
              if (pq) {
                if (pq.hinhAnh) q.hinhAnh = pq.hinhAnh;
                if (Array.isArray(pq.luaChon) && Array.isArray(q.luaChon)) {
                  q.luaChon.forEach(opt => {
                    const po = pq.luaChon.find(o => String(o.key).toUpperCase() === String(opt.key).toUpperCase());
                    if (po && po.hinhAnh) opt.hinhAnh = po.hinhAnh;
                  });
                }
              }
            });
            renderStudentQuestionCards();
          }
        }
        try {
          const cacheKey = "EduTest_CachedAvailableExams_" + (currentStudent?.username || "").trim().toUpperCase();
          localStorage.setItem(cacheKey, JSON.stringify(examList));
        } catch (e) {}
      }
    }
  } catch (err) {
    console.warn("autoPatchMissingExamImages warning:", err);
  }
}

async function loadAvailableExams() {
  const grid = document.getElementById("studentExamsGrid");

  // 1. Tối ưu Instant Cache: Hiển thị ngay lập tức danh sách đề thi cũ từ bộ nhớ tạm (0.01s)
  const cacheKey = "EduTest_CachedAvailableExams_" + (currentStudent?.username || "").trim().toUpperCase();
  let hasCachedRender = false;
  try {
    const rawCache = localStorage.getItem(cacheKey);
    if (rawCache) {
      const parsedCache = JSON.parse(rawCache);
      if (Array.isArray(parsedCache) && parsedCache.length > 0) {
        availableExams = parsedCache;
        renderExamList(availableExams);
  autoPatchMissingExamImages(availableExams);
        hasCachedRender = true;
      }
    }
  } catch (eCache) {}

  if (!hasCachedRender && grid) {
    grid.innerHTML = `
      <div class="loading-state-card">
        <div class="spinner" style="display: block; width: 30px; height: 30px; margin: 0 auto 1rem;"></div>
        <p>Đang tải danh sách bài kiểm tra cho lớp ${escapeHtml(currentStudent.lop)}...</p>
      </div>
    `;
  }

  let exams = [];

  // Tự động tải ngầm danh bạ giáo viên từ Hub để phân giải họ tên thay cho SĐT
  if (!localStorage.getItem("cached_teachers_directory")) {
    fetch(`${DEFAULT_GAS_API_URL}?action=getTeacherHubDirectory`, { method: "GET" })
      .then(res => res.ok ? res.json() : null)
      .then(res => {
        if (res && res.success && Array.isArray(res.teachers) && res.teachers.length > 0) {
          localStorage.setItem("cached_teachers_directory", JSON.stringify(res.teachers));
          if (availableExams && availableExams.length > 0) {
            renderExamList(availableExams);
          }
        }
      })
      .catch(() => {});
  }

  let serverData = null;
  const getUrl = `${API_URL}?action=getStudentExams&lop=${encodeURIComponent(currentStudent.lop)}&usernameHS=${encodeURIComponent(currentStudent.username)}&_t=${Date.now()}`;
  try {
    // 2. Ưu tiên GET trực tiếp siêu tốc (tránh redirect và preflight của POST trên Google Apps Script)
    const getRes = await fetch(getUrl);
    const getText = await getRes.text();
    if (getText && !getText.trim().startsWith("<")) {
      serverData = JSON.parse(getText);
    }
  } catch (getErr) {
    console.warn("GET getStudentExams thất bại, thử POST fallback:", getErr);
    // 3. Dự phòng POST nếu GET bị lỗi kết nối
    try {
      const postRes = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "getStudentExams",
          lop: currentStudent.lop,
          usernameHS: currentStudent.username
        })
      });
      const postText = await postRes.text();
      if (postText && !postText.trim().startsWith("<")) {
        serverData = JSON.parse(postText);
      }
    } catch (postErr) {
      console.warn("POST getStudentExams cũng thất bại:", postErr);
    }
  }

  if (serverData && Array.isArray(serverData.exams)) {
    exams = serverData.exams;
  }

  // Dự phòng tính điểm trắc nghiệm từ chi tiết câu hỏi nếu máy chủ chưa trả về diemTN riêng
  if (Array.isArray(exams) && currentStudent?.username) {
    exams.forEach(exam => {
      if (exam.daLam) {
        if (exam.diemTN === undefined && Array.isArray(exam.chiTietKetQua) && exam.chiTietKetQua.length > 0) {
          const hasDiemDat = exam.chiTietKetQua.some(it => it.diemDat !== undefined && it.diemDat !== null);
          if (hasDiemDat) {
            exam.diemTN = Math.round(exam.chiTietKetQua.reduce((s, it) => s + (Number(it.diemDat) || 0), 0) * 100) / 100;
          }
        }
        if (exam.diemTL === undefined && exam.diemCu !== undefined && exam.diemCu !== null && exam.diemTN !== undefined) {
          if (Number(exam.diemCu) > Number(exam.diemTN)) {
            exam.diemTL = Math.round((Number(exam.diemCu) - Number(exam.diemTN)) * 100) / 100;
          }
        }
      }
    });
  }

  // NGUYÊN TẮC: DỮ LIỆU TỪ MÁY CHỦ GOOGLE SHEETS LÀ NGUỒN CHUẨN XÁC NHẤT (SOURCE OF TRUTH)
  // Nếu máy chủ báo học sinh CHƯA làm (hoặc Thầy/Cô vừa xóa điểm trên Sheets để cho học sinh làm lại):
  // -> BẮT BUỘC phải xóa sạch cache cũ trên trình duyệt để mở khóa cho học sinh làm bài ngay lập tức!
  const localSubmitted = getLocalSubmittedExams(currentStudent.username);
  exams = exams.map(exam => {
    if (serverData && serverData.success) {
      if (exam.daLam) {
        // Server xác nhận đã nộp bài
        saveLocalSubmittedExam(currentStudent.username, exam.maDe, {
          cheDoThi: isOfficialExamCheck(exam) ? "chinh_thuc" : "on_tap",
          diemCu: exam.diemCu,
          diemTN: exam.diemTN,
          diemTL: exam.diemTL,
          tongDiem: exam.tongDiem,
          thoiGianNopCu: exam.thoiGianNopCu
        });
        return exam;
      } else {
        // Server xác nhận CHƯA làm (hoặc Thầy/Cô đã xóa điểm để cho làm lại):
        // Xóa sạch cache cục bộ để mở khóa đề thi ngay lập tức!
        removeLocalSubmittedExam(currentStudent.username, exam.maDe);
        return {
          ...exam,
          daLam: false,
          diemCu: null,
          thoiGianNopCu: null
        };
      }
    } else {
      // Chỉ khi mất mạng hoàn toàn (offline) mới dùng tạm dữ liệu cache
      const localInfo = localSubmitted[exam.maDe];
      return {
        ...exam,
        daLam: !!(exam.daLam || localInfo),
        diemCu: (exam.diemCu !== undefined && exam.diemCu !== null) ? exam.diemCu : (localInfo ? localInfo.diemCu : null),
        thoiGianNopCu: exam.thoiGianNopCu || (localInfo ? localInfo.thoiGianNopCu || localInfo.time : null)
      };
    }
  });

  // Cập nhật danh sách đề thi chuẩn và lưu vào cache tức thì cho lần mở sau
  availableExams = exams;
  renderExamList(availableExams);
  try {
    localStorage.setItem(cacheKey, JSON.stringify(availableExams));
  } catch (eSaveCache) {}
}

/**
 * Trợ giúp lấy tên hiển thị của Giáo viên tạo đề (Ưu tiên Họ tên GV, không lấy SĐT / Mã GV)
 */
function getTeacherDisplayName(exam) {
  if (!exam) return "Giáo viên";

  const isRawIdOrPhone = (val) => {
    if (!val) return false;
    const s = String(val).trim();
    return /^0?\d{8,11}$/.test(s) || /^GV\d+$/i.test(s) || /^\d+$/.test(s);
  };

  // 1. Nếu đề thi trả về sẵn hoTenGV hoặc tenGV hợp lệ
  if (exam.hoTenGV && String(exam.hoTenGV).trim() && !isRawIdOrPhone(exam.hoTenGV)) {
    return String(exam.hoTenGV).trim();
  }
  if (exam.tenGV && String(exam.tenGV).trim() && !isRawIdOrPhone(exam.tenGV)) {
    return String(exam.tenGV).trim();
  }
  if (exam.duLieuDe?.hoTenGV && String(exam.duLieuDe.hoTenGV).trim() && !isRawIdOrPhone(exam.duLieuDe.hoTenGV)) {
    return String(exam.duLieuDe.hoTenGV).trim();
  }
  if (exam.duLieuDe?.tenGV && String(exam.duLieuDe.tenGV).trim() && !isRawIdOrPhone(exam.duLieuDe.tenGV)) {
    return String(exam.duLieuDe.tenGV).trim();
  }

  // 2. Tra cứu theo mã giáo viên từ danh bạ Hub (cached_teachers_directory)
  const uGv = String(exam.usernameGV || "").trim().toLowerCase();
  try {
    const rawDir = localStorage.getItem("cached_teachers_directory");
    if (rawDir) {
      const teachers = JSON.parse(rawDir);
      if (Array.isArray(teachers)) {
        if (uGv) {
          const match = teachers.find(t => {
            const tu = String(t.maGV || t.username || t.usernameGV || "").trim().toLowerCase();
            return tu === uGv || tu.replace(/^0+/, "") === uGv.replace(/^0+/, "");
          });
          if (match && (match.hoTenGV || match.hoTen || match.tenGV)) {
            return String(match.hoTenGV || match.hoTen || match.tenGV).trim();
          }
        }
        // Thử khớp theo URL máy chủ Web App nếu có
        const currentServer = (typeof API_URL !== "undefined" ? API_URL : "") || localStorage.getItem("student_gas_api_url") || "";
        if (currentServer) {
          const sMatch = teachers.find(t => t.serverUrl && t.serverUrl.trim() === currentServer.trim());
          if (sMatch && (sMatch.hoTenGV || sMatch.hoTen || sMatch.tenGV)) {
            return String(sMatch.hoTenGV || sMatch.hoTen || sMatch.tenGV).trim();
          }
        }
      }
    }
  } catch (e) {}

  // 3. Nếu usernameGV không phải là SĐT/Mã ID thì hiển thị usernameGV
  if (exam.usernameGV && !isRawIdOrPhone(exam.usernameGV)) {
    return String(exam.usernameGV).trim();
  }

  return "Thầy/Cô bộ môn";
}

/**
 * Trợ giúp lấy chính xác số lượng câu hỏi tự luận của đề thi
 */
function getExamEssayCount(exam) {
  if (!exam) return 0;
  if (typeof exam.soCauTuLuan === "number" && exam.soCauTuLuan > 0) return exam.soCauTuLuan;
  const tuLuan = exam.tuLuan || exam.duLieuDe?.tuLuan;
  if (!tuLuan) return 0;
  if (Array.isArray(tuLuan.danhSachCauHoi) && tuLuan.danhSachCauHoi.length > 0) {
    return tuLuan.danhSachCauHoi.length;
  }
  if (tuLuan.noiDung && String(tuLuan.noiDung).trim().length > 0) {
    return 1;
  }
  return 0;
}

function formatSubmitTimeDisplay(timeStr) {
  if (!timeStr) return "";
  try {
    const d = new Date(timeStr);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      const seconds = String(d.getSeconds()).padStart(2, '0');
      return `${hours}:${minutes}:${seconds} ${day}/${month}/${year}`;
    }
  } catch (e) {}
  return String(timeStr);
}

function renderExamList(availableExams) {
  const grid = document.getElementById("studentExamsGrid");
  if (!grid) return;

  if (availableExams.length === 0) {
    const isCentralHub = (API_URL === DEFAULT_GAS_API_URL);
    grid.innerHTML = `
      <div class="loading-state-card">
        <svg style="width: 48px; height: 48px; margin: 0 auto 1rem; color: #64748b;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
        </svg>
        <h3 style="color: #cbd5e1; margin-bottom: 0.5rem;">${isCentralHub ? "Bạn đang ở Cổng Trung Tâm" : "Hiện chưa có kỳ thi nào đang mở"}</h3>
        <p>${isCentralHub ? `Để xem bài thi của lớp <strong>${escapeHtml(currentStudent.lop)}</strong>, bạn vui lòng đăng nhập và chọn đúng Thầy/Cô phụ trách phòng thi hoặc mở link bài thi do Thầy/Cô gửi.` : `Khi giáo viên mở đề thi cho lớp <strong>${escapeHtml(currentStudent.lop)}</strong>, bài thi sẽ tự động hiển thị tại đây.`}</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = "";
  availableExams.forEach((exam, idx) => {
    const card = document.createElement("div");
    card.className = "exam-card-item";

    const essayCount = getExamEssayCount(exam);
    const hasGoogleForm = !!(exam.tuLuan && exam.tuLuan.linkForm);
    const isChinhThuc = isOfficialExamCheck(exam);
    const isAllowReview = isReviewAllowedCheck(exam);
    const isAllowScore = (exam.choXemDiem !== false);
    const hasDone = !!(exam.daLam || (exam.diemCu !== null && exam.diemCu !== undefined));
    const formattedSubmitTime = formatSubmitTimeDisplay(exam.thoiGianNopCu);

    // Thiết kế trạng thái hiển thị theo loại kỳ thi
    let statusBadgeHtml = "";
    let actionBtnHtml = "";
    let noticeAlertHtml = "";

    if (isChinhThuc) {
      // 1. THI / KIỂM TRA CHÍNH THỨC: CHỈ ĐƯỢC LÀM 1 LẦN DUY NHẤT
      if (hasDone) {
        if (isAllowReview) {
          // GIÁO VIÊN CẤU HÌNH CHO XEM LẠI BÀI (SAU KHI THI XONG)
          statusBadgeHtml = `<span class="badge-review-tag allowed" style="background: #e0f2fe; color: #0369a1; border: 1.5px solid #bae6fd; font-weight: 800;">👁️ ĐÃ THI (ĐƯỢC XEM BÀI)</span>`;
          const essayList = getExamEssayQuestions(exam.tuLuan);
          const hasCardEssay = (essayCount > 0) || (essayList.length > 0) || !!(exam.tuLuan && (exam.tuLuan.noiDung || exam.tuLuan.linkForm));
          const hasTLScore = hasCardEssay && (exam.diemTL !== null && exam.diemTL !== undefined && exam.diemTL !== "" && !isNaN(Number(exam.diemTL)));
          const cardDisplayScore = (exam.tongDiem !== null && exam.tongDiem !== undefined && exam.tongDiem !== "")
            ? exam.tongDiem
            : ((exam.diemCu !== null && exam.diemCu !== undefined) ? exam.diemCu : 0);
          let scoreDetailSubText = '';
          if (hasCardEssay) {
            if (hasTLScore) {
              const displayTN = (exam.diemTN !== undefined && exam.diemTN !== null) ? exam.diemTN : Math.round((Number(cardDisplayScore) - Number(exam.diemTL)) * 100) / 100;
              scoreDetailSubText = `<div style="font-size: 0.75rem; color: #0284c7; margin-top: 2px; font-weight: 600;">(TN: ${displayTN}đ + TL: ${exam.diemTL}đ)</div>`;
            } else {
              const displayTN = (exam.diemTN !== undefined && exam.diemTN !== null) ? exam.diemTN : cardDisplayScore;
              scoreDetailSubText = `<div style="font-size: 0.75rem; color: #b45309; margin-top: 2px;">(Điểm TN: ${displayTN}đ - Chờ điểm TL)</div>`;
            }
          }

          noticeAlertHtml = `
            <div style="margin-top: 0.6rem; padding: 0.5rem 0.75rem; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; color: #0369a1; font-size: 0.82rem;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; flex-wrap: wrap;">
                <span style="font-weight: 700; color: #0284c7; display: flex; align-items: center; gap: 4px;">
                  ✅ Đã nộp bài (Giáo viên đã mở xem lại)
                </span>
                ${(cardDisplayScore !== null && cardDisplayScore !== undefined && isAllowScore) ? `
                  <div style="text-align: right;">
                    <span style="font-weight: 800; color: #0284c7; font-size: 1rem;">${cardDisplayScore} điểm</span>
                    ${scoreDetailSubText}
                  </div>
                ` : ''}
              </div>
              ${formattedSubmitTime ? `<div style="font-size: 0.75rem; color: #64748b; margin-top: 3px;">⏱ Nộp lúc: ${formattedSubmitTime}</div>` : ''}
            </div>
          `;
          actionBtnHtml = `
            <button type="button" class="btn-start-exam btn-review-exam-dashboard" data-index="${idx}" data-made="${exam.maDe}" style="background: linear-gradient(135deg, #0284c7, #0369a1); box-shadow: 0 4px 12px rgba(2, 132, 199, 0.3);">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
              <span>👁️ Xem Lại Bài Làm & Đáp Án</span>
            </button>
          `;
        } else {
          // GIÁO VIÊN CẤU HÌNH KHÔNG CHO XEM LẠI BÀI (ĐANG TRONG THỜI GIAN THI)
          statusBadgeHtml = `<span class="badge-review-tag" style="background: #fef2f2; color: #dc2626; border: 1.5px solid #fecaca; font-weight: 800;">🚫 ĐÃ THI (KHÓA LÀM LẠI)</span>`;
          const essayList = getExamEssayQuestions(exam.tuLuan);
          const hasCardEssay = (essayCount > 0) || (essayList.length > 0) || !!(exam.tuLuan && (exam.tuLuan.noiDung || exam.tuLuan.linkForm));
          const hasTLScore = hasCardEssay && (exam.diemTL !== null && exam.diemTL !== undefined && exam.diemTL !== "" && !isNaN(Number(exam.diemTL)));
          const cardDisplayScore = (exam.tongDiem !== null && exam.tongDiem !== undefined && exam.tongDiem !== "")
            ? exam.tongDiem
            : ((exam.diemCu !== null && exam.diemCu !== undefined) ? exam.diemCu : 0);
          let scoreDetailSubText = '';
          if (hasCardEssay) {
            if (hasTLScore) {
              const displayTN = (exam.diemTN !== undefined && exam.diemTN !== null) ? exam.diemTN : Math.round((Number(cardDisplayScore) - Number(exam.diemTL)) * 100) / 100;
              scoreDetailSubText = `<div style="font-size: 0.75rem; color: #dc2626; margin-top: 2px; font-weight: 600;">(TN: ${displayTN}đ + TL: ${exam.diemTL}đ)</div>`;
            } else {
              const displayTN = (exam.diemTN !== undefined && exam.diemTN !== null) ? exam.diemTN : cardDisplayScore;
              scoreDetailSubText = `<div style="font-size: 0.75rem; color: #b45309; margin-top: 2px;">(Điểm TN: ${displayTN}đ - Chờ điểm TL)</div>`;
            }
          }

          noticeAlertHtml = `
            <div style="margin-top: 0.6rem; padding: 0.5rem 0.75rem; background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; color: #9f1239; font-size: 0.82rem;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; flex-wrap: wrap;">
                <span style="font-weight: 700; color: #dc2626; display: flex; align-items: center; gap: 4px;">
                  ⚠️ Đã nộp bài (Khóa làm lại & xem bài)
                </span>
                ${(cardDisplayScore !== null && cardDisplayScore !== undefined && isAllowScore) ? `
                  <div style="text-align: right;">
                    <span style="font-weight: 800; color: #dc2626; font-size: 1rem;">${cardDisplayScore} điểm</span>
                    ${scoreDetailSubText}
                  </div>
                ` : ''}
              </div>
              ${formattedSubmitTime ? `<div style="font-size: 0.75rem; color: #64748b; margin-top: 3px;">⏱ Nộp lúc: ${formattedSubmitTime}</div>` : ''}
            </div>
          `;
          actionBtnHtml = `
            <button type="button" class="btn-start-exam btn-exam-locked" data-index="${idx}" disabled style="background: #94a3b8; cursor: not-allowed; box-shadow: none; opacity: 0.85; pointer-events: none;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
              <span>Đã Nộp Bài (Chỉ thi 1 lần)</span>
            </button>
          `;
        }
      } else {
        const reviewNotice = isAllowReview ? " (Được xem sau thi)" : "";
        statusBadgeHtml = `<span class="badge-review-tag locked" title="Khóa làm lại, thi chính thức 1 lần duy nhất">🔒 Thi chính thức${reviewNotice}</span>`;
        actionBtnHtml = `
          <button type="button" class="btn-start-exam" data-index="${idx}">
            <span>Bắt Đầu Làm Bài</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
          </button>
        `;
      }
    } else {
      // 2. ÔN TẬP / LUYỆN TẬP: LÀM NHIỀU LẦN (HIỆN ĐIỂM LẦN CUỐI CÙNG TRÊN GOOGLE SHEETS)
      if (hasDone) {
        const hasScore = (exam.diemCu !== null && exam.diemCu !== undefined);
        const scoreBadgeText = hasScore ? `: ${exam.diemCu}đ` : "";

        statusBadgeHtml = `<span class="badge-review-tag allowed" style="background: #ecfdf5; color: #047857; border: 1.5px solid #a7f3d0; font-weight: 800;">🔄 ĐÃ ÔN LUYỆN${scoreBadgeText}</span>`;
        noticeAlertHtml = `
          <div style="margin-top: 0.6rem; padding: 0.5rem 0.75rem; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; color: #065f46; font-size: 0.82rem;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; flex-wrap: wrap;">
              <span style="font-weight: 700; color: #059669; display: flex; align-items: center; gap: 4px;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                Điểm lưu hệ thống (lần cuối)
              </span>
              ${hasScore ? `
                <span style="font-weight: 800; color: #059669; font-size: 1rem;">${exam.diemCu} điểm</span>
              ` : ''}
            </div>
            ${formattedSubmitTime ? `<div style="font-size: 0.75rem; color: #64748b; margin-top: 3px;">⏱ Nộp lúc: ${formattedSubmitTime}</div>` : ''}
          </div>
        `;
        actionBtnHtml = `
          <button type="button" class="btn-start-exam" data-index="${idx}" style="background: linear-gradient(135deg, #059669, #047857);">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
            <span>Tiếp Tục Ôn Luyện (Làm Lại)</span>
          </button>
        `;
      } else {
        statusBadgeHtml = `<span class="badge-review-tag allowed" title="Cho phép học sinh xem lại bài làm và đáp án sau khi nộp">📖 Ôn tập (Làm nhiều lần)</span>`;
        actionBtnHtml = `
          <button type="button" class="btn-start-exam" data-index="${idx}">
            <span>Bắt Đầu Làm Bài</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
          </button>
        `;
      }
    }

    card.innerHTML = `
      <div class="exam-card-top">
        <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap;">
          <span class="badge-open-live">
            <span class="dot-pulsing"></span>
            <span>Đang Mở Thi</span>
          </span>
          ${statusBadgeHtml}
        </div>
        <span class="exam-card-code">${exam.maDe}</span>
      </div>

      <h3 class="exam-card-title">${exam.tenKyThi}</h3>

      <div class="exam-meta-list">
        <div class="exam-meta-row">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span>Thời gian: <strong>${exam.thoiGian} phút</strong></span>
        </div>
        <div class="exam-meta-row">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <span>Số câu trắc nghiệm: <strong>${exam.soCauHoi || (exam.cauHoi ? exam.cauHoi.length : 0)} câu</strong></span>
        </div>
        ${essayCount > 0 ? `
          <div class="exam-meta-row exam-meta-essay" style="color: #047857;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: #059669;"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            <span>Số câu tự luận: <strong style="color: #047857;">${essayCount} câu</strong></span>
          </div>
        ` : ''}
        <div class="exam-meta-row">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          <span>Giáo viên tạo: <strong>${escapeHtml(getTeacherDisplayName(exam))}</strong></span>
        </div>
        <div class="exam-meta-row">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <span>Chế độ kỳ thi: <strong style="color: ${isChinhThuc ? '#0284c7' : '#10b981'};">${isChinhThuc ? 'Thi chính thức (Chỉ làm 1 lần)' : 'Ôn tập (Làm nhiều lần, lấy điểm lần cuối)'}</strong></span>
        </div>
        <div class="exam-meta-row">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20V10M18 20V4M6 20v-4"/></svg>
          <span>Xem điểm số: <strong style="color: ${isAllowScore ? '#10b981' : '#f59e0b'};">${isAllowScore ? 'Cho xem điểm' : 'Khóa xem điểm (Bảo mật điểm)'}</strong></span>
        </div>
      </div>

      ${noticeAlertHtml}
      <div style="margin-top: 0.75rem;">
        ${actionBtnHtml}
      </div>
    `;

    grid.appendChild(card);
  });

  // Bắt sự kiện bấm vào thi hoặc xem lại bài từ Bảng điều khiển
  grid.querySelectorAll(".btn-start-exam").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const idx = parseInt(e.currentTarget.dataset.index);
      const exam = availableExams[idx];
      if (!exam) return;

      // Nút Xem lại bài làm từ màn hình chính
      if (e.currentTarget.classList.contains("btn-review-exam-dashboard")) {
        e.preventDefault();
        e.stopPropagation();
        openExamReviewFromDashboard(exam, e.currentTarget);
        return;
      }

      const isOfficial = isOfficialExamCheck(exam);
      if (isOfficial && exam.daLam) {
        showToast("Đã hoàn thành", "Bạn đã nộp bài kiểm tra chính thức này rồi! Kỳ thi chính thức chỉ được làm bài 1 lần duy nhất.", "error", 5000);
        alert(`⚠️ THÔNG BÁO:\n\nBạn đã hoàn thành bài kiểm tra chính thức: "${exam.tenKyThi}" rồi!\n\nKỳ thi chính thức chỉ cho phép làm bài 1 lần duy nhất để đảm bảo tính công bằng. Bạn không thể làm lại.`);
        return;
      }

      enterExamRoom(exam);
    });
  });

  // Tự động kiểm tra nếu vào link trực tiếp phòng thi qua URL ?exam=...
  if (urlParams) {
    const directExamCode = urlParams.get("exam");
    if (directExamCode) {
      const directExam = availableExams.find(e => e.maDe === directExamCode);
      if (directExam && isOfficialExamCheck(directExam) && directExam.daLam) {
        showToast("Đã hoàn thành", `Bạn đã hoàn thành bài kiểm tra "${directExam.tenKyThi}" rồi!`, "error", 6000);
        setTimeout(() => {
          alert(`⚠️ BẠN ĐÃ LÀM BÀI NÀY RỒI!\n\nBài kiểm tra: "${directExam.tenKyThi}" (${directExam.maDe}) là kỳ thi chính thức (chỉ được làm 1 lần).\nĐiểm số của bạn đã được ghi nhận vào hệ thống. Bạn không thể làm lại.`);
        }, 350);
      }
    }
  }
}

// Lấy danh sách đề thi từ localStorage phù hợp với lớp học sinh
function getLocalAvailableExams(studentClass) {
  return [];
}

/**
 * Thuật toán Fisher-Yates shuffle để xáo trộn ngẫu nhiên vị trí các câu hỏi
 */
function shuffleArray(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ============================================================================
// HỆ THỐNG GIÁM SÁT TOÀN MÀN HÌNH & CHỐNG GIAN LẬN KHI THI (PROCTORING)
// ============================================================================
let isProctoringActive = false;
let currentExamMaxViolations = 5;
let currentExamViolations = 0;
let lastViolationTimestamp = 0;
let isViolationModalShowing = false;
let examPendingStart = null;
let proctoringWatchdogTimer = null;

// Kiểm tra toàn màn hình
function isFullScreenActive() {
  return !!(
    document.fullscreenElement || 
    document.webkitFullscreenElement || 
    document.mozFullScreenElement || 
    document.msFullscreenElement
  );
}

// Bật Toàn Màn Hình
function enterFullScreen() {
  const elem = document.documentElement;
  try {
    if (elem.requestFullscreen) {
      elem.requestFullscreen().catch(err => console.warn("Fullscreen request error:", err));
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen();
    } else if (elem.msRequestFullscreen) {
      elem.msRequestFullscreen();
    }
  } catch (err) {
    console.warn("enterFullScreen error:", err);
  }
}

// Thoát Toàn Màn Hình
function exitFullScreen() {
  try {
    if (isFullScreenActive()) {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      }
    }
  } catch (err) {
    console.warn("exitFullScreen error:", err);
  }
}

// Lắng nghe các sự kiện vi phạm (Thoát fullscreen, rời tab, blur, resize, escape)
function handleFullscreenChange() {
  if (!isProctoringActive || isSubmittingExam) return;
  if (!isFullScreenActive()) {
    // Đóng các modal phụ để modal cảnh báo vi phạm nổi lên khóa màn hình
    const submitModal = document.getElementById("modalConfirmSubmitExam");
    if (submitModal) submitModal.style.display = "none";
    const incModal = document.getElementById("modalIncompleteExam");
    if (incModal) incModal.style.display = "none";

    triggerExamViolation("Thoát chế độ toàn màn hình");
  } else {
    // Trình duyệt đang ở chế độ toàn màn hình hợp lệ
    const modal = document.getElementById("modalExamViolation");
    if (modal && isViolationModalShowing) {
      modal.style.display = "none";
      isViolationModalShowing = false;
    }
    // Đặt timestamp về 0 để nếu học sinh tiếp tục nhấn ESC sẽ lập tức bị bắt lỗi lần tiếp theo
    lastViolationTimestamp = 0;
  }
}

function handleVisibilityChange() {
  if (!isProctoringActive || isSubmittingExam) return;
  if (document.visibilityState === "hidden") {
    triggerExamViolation("Mở tab mới hoặc thu nhỏ trình duyệt");
  }
}

function handleWindowBlur() {
  if (!isProctoringActive || isSubmittingExam) return;
  triggerExamViolation("Rời khỏi cửa sổ phòng thi");
}

function handleWindowResize() {
  if (!isProctoringActive || isSubmittingExam) return;
  if (!isFullScreenActive()) {
    const submitModal = document.getElementById("modalConfirmSubmitExam");
    if (submitModal) submitModal.style.display = "none";
    const incModal = document.getElementById("modalIncompleteExam");
    if (incModal) incModal.style.display = "none";

    triggerExamViolation("Thu nhỏ kích thước màn hình thi");
  }
}

function handleKeyDownProctoring(e) {
  if (!isProctoringActive || isSubmittingExam) return;
  if (e.key === "Escape" || e.keyCode === 27) {
    setTimeout(() => {
      if (!isFullScreenActive()) {
        const submitModal = document.getElementById("modalConfirmSubmitExam");
        if (submitModal) submitModal.style.display = "none";
        const incModal = document.getElementById("modalIncompleteExam");
        if (incModal) incModal.style.display = "none";
        triggerExamViolation("Nhấn phím ESC để thoát toàn màn hình");
      }
    }, 50);
  }
}

function startProctoringListeners(maxAllowed) {
  isProctoringActive = true;
  currentExamMaxViolations = (Number(maxAllowed) > 0) ? Number(maxAllowed) : 5;
  currentExamViolations = 0;
  isViolationModalShowing = false;
  lastViolationTimestamp = 0;

  // Cập nhật tag header
  const proctoringTag = document.getElementById("examProctoringTag");
  const countSpan = document.getElementById("proctoringViolationCount");
  const maxSpan = document.getElementById("proctoringMaxAllowed");
  if (proctoringTag) proctoringTag.style.display = "inline-flex";
  if (countSpan) countSpan.textContent = "0";
  if (maxSpan) maxSpan.textContent = currentExamMaxViolations;

  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
  document.addEventListener("mozfullscreenchange", handleFullscreenChange);
  document.addEventListener("MSFullscreenChange", handleFullscreenChange);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleWindowBlur);
  window.addEventListener("resize", handleWindowResize);
  window.addEventListener("keydown", handleKeyDownProctoring, true);

  // WATCHDOG TIMER: Giám sát liên tục mỗi 400ms (nhanh gấp đôi để triệt tiêu mọi kẽ hở)
  // Đảm bảo học sinh KHÔNG THỂ ở chế độ thu nhỏ mà không bị bắt lỗi
  if (proctoringWatchdogTimer) clearInterval(proctoringWatchdogTimer);
  proctoringWatchdogTimer = setInterval(() => {
    if (!isProctoringActive || isSubmittingExam) {
      clearInterval(proctoringWatchdogTimer);
      proctoringWatchdogTimer = null;
      return;
    }
    // Nếu học sinh đang không ở toàn màn hình
    if (!isFullScreenActive()) {
      const submitModal = document.getElementById("modalConfirmSubmitExam");
      if (submitModal) submitModal.style.display = "none";
      const incModal = document.getElementById("modalIncompleteExam");
      if (incModal) incModal.style.display = "none";

      const violationModal = document.getElementById("modalExamViolation");
      if (!isViolationModalShowing || !violationModal || violationModal.style.display !== "flex") {
        isViolationModalShowing = false;
        triggerExamViolation("Thoát chế độ toàn màn hình");
      }
    }
  }, 400);
}

function stopProctoringListeners() {
  isProctoringActive = false;
  isViolationModalShowing = false;

  if (proctoringWatchdogTimer) {
    clearInterval(proctoringWatchdogTimer);
    proctoringWatchdogTimer = null;
  }

  const proctoringTag = document.getElementById("examProctoringTag");
  if (proctoringTag) proctoringTag.style.display = "none";

  const violationModal = document.getElementById("modalExamViolation");
  if (violationModal) violationModal.style.display = "none";

  document.removeEventListener("fullscreenchange", handleFullscreenChange);
  document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
  document.removeEventListener("mozfullscreenchange", handleFullscreenChange);
  document.removeEventListener("MSFullscreenChange", handleFullscreenChange);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("blur", handleWindowBlur);
  window.removeEventListener("resize", handleWindowResize);
  window.removeEventListener("keydown", handleKeyDownProctoring, true);

  exitFullScreen();
}

function triggerExamViolation(reasonText = "Thoát toàn màn hình / Chuyển tab") {
  if (!isProctoringActive || isSubmittingExam) return;
  if (isViolationModalShowing) return;

  const now = Date.now();
  // Debounce 1.0s chỉ để tránh trùng lặp giữa 3 sự kiện đồng thời (blur + visibility + fullscreen)
  if (lastViolationTimestamp > 0 && (now - lastViolationTimestamp < 1000)) {
    // Đang trong nhịp debounce sự kiện đồng thời: đảm bảo modal vi phạm vẫn bật để khóa màn hình
    const modal = document.getElementById("modalExamViolation");
    if (modal && !isFullScreenActive()) {
      isViolationModalShowing = true;
      modal.style.display = "flex";
    }
    return;
  }
  lastViolationTimestamp = now;

  currentExamViolations++;

  // Cập nhật tag trên header phòng thi
  const countSpan = document.getElementById("proctoringViolationCount");
  if (countSpan) countSpan.textContent = currentExamViolations;

  // KIỂM TRA: NẾU VƯỢT QUÁ SỐ LẦN CHO PHÉP (Ví dụ cấu hình 4, lần thứ 5 vi phạm) -> TỰ ĐỘNG NỘP BÀI!
  if (currentExamViolations > currentExamMaxViolations) {
    stopProctoringListeners();
    alert(`🚨 BẠN ĐÃ VI PHẠM QUY CHẾ THI QUÁ ${currentExamMaxViolations} LẦN CHO PHÉP!\n\n• Hành vi: ${reasonText}.\n• Số lần vi phạm: ${currentExamViolations}/${currentExamMaxViolations} lần.\n\nHệ thống ĐÃ TỰ ĐỘNG THU VÀ NỘP BÀI THI CỦA BẠN NGAY LẬP TỨC!`);
    submitStudentExam(false, true, `Vi phạm quy chế thi ${currentExamViolations} lần (${reasonText})`);
    return;
  }

  // NẾU CHƯA VƯỢT QUÁ SỐ LẦN CHO PHÉP -> MỞ MODAL CẢNH BÁO VI PHẠM
  isViolationModalShowing = true;
  const modal = document.getElementById("modalExamViolation");
  const reasonEl = document.getElementById("violationReasonText");
  const currentNumEl = document.getElementById("violationCurrentNum");
  const maxNumEl = document.getElementById("violationMaxNum");
  const alertMaxEl = document.getElementById("violationAlertMaxText");
  const alertNextEl = document.getElementById("violationAlertNextText");
  const alertMsgEl = document.getElementById("violationAlertMsg");

  if (reasonEl) reasonEl.textContent = reasonText;
  if (currentNumEl) currentNumEl.textContent = currentExamViolations;
  if (maxNumEl) maxNumEl.textContent = currentExamMaxViolations;
  if (alertMaxEl) alertMaxEl.textContent = currentExamMaxViolations;
  if (alertNextEl) alertNextEl.textContent = currentExamMaxViolations + 1;

  if (alertMsgEl) {
    if (currentExamViolations === currentExamMaxViolations) {
      alertMsgEl.style.background = "#fef2f2";
      alertMsgEl.style.borderColor = "#f87171";
      alertMsgEl.style.color = "#991b1b";
      alertMsgEl.innerHTML = `🚨 <strong>CẢNH BÁO NGUY HIỂM: ĐÂY LÀ LẦN VI PHẠM THỨ ${currentExamViolations}/${currentExamMaxViolations}!</strong><br>Nếu bạn thu nhỏ màn hình hoặc mở tab thêm 1 lần nữa (lần thứ ${currentExamMaxViolations + 1}), bài thi sẽ <strong>TỰ ĐỘNG BỊ NỘP NGAY LẬP TỨC</strong>!`;
    } else {
      const remaining = currentExamMaxViolations - currentExamViolations;
      alertMsgEl.style.background = "#fffbeb";
      alertMsgEl.style.borderColor = "#fde68a";
      alertMsgEl.style.color = "#92400e";
      alertMsgEl.innerHTML = `⚠️ <strong>Lưu ý:</strong> Bạn còn <strong>${remaining}</strong> lần cảnh báo. Nếu vi phạm quá ${currentExamMaxViolations} lần (đến lần thứ <strong>${currentExamMaxViolations + 1}</strong>), hệ thống sẽ <strong>TỰ ĐỘNG THU & NỘP BÀI THI NGAY</strong>!`;
    }
  }

  if (modal) modal.style.display = "flex";
}

// Học sinh bấm nút quay lại toàn màn hình từ modal vi phạm
function resumeExamFromViolation() {
  const modal = document.getElementById("modalExamViolation");
  // Gọi bật toàn màn hình trực tiếp từ click người dùng
  enterFullScreen();

  // Kiểm tra sau khi bật toàn màn hình
  setTimeout(() => {
    if (isFullScreenActive()) {
      if (modal) modal.style.display = "none";
      isViolationModalShowing = false;
      // QUAN TRỌNG: Đặt timestamp về 0 để nếu học sinh tiếp tục nhấn ESC (lần 2, 3...)
      // thì hệ thống sẽ lập tức nhận diện là lần vi phạm mới, không bị debounce nuốt mất!
      lastViolationTimestamp = 0;
    } else {
      // Nếu chưa bật được toàn màn hình, tiếp tục gọi lại và giữ nguyên modal để khóa màn hình
      enterFullScreen();
      if (modal) modal.style.display = "flex";
      isViolationModalShowing = true;
    }
  }, 250);
}

// Mở modal xác nhận vào thi chính thức (Yêu cầu toàn màn hình)
function openStartExamConfirmationModal(exam) {
  examPendingStart = exam;
  const modal = document.getElementById("modalConfirmStartExam");
  const titleEl = document.getElementById("startExamModalTitle");
  const durEl = document.getElementById("startExamModalDuration");
  const qEl = document.getElementById("startExamModalQuestions");
  const allowedEl = document.getElementById("startExamAllowedViolations");
  const rulesMaxEl = document.getElementById("startExamRulesMax");
  const rulesNextEl = document.getElementById("startExamRulesNext");

  const maxAllowed = Number(exam.soLanViPhamChoPhep) > 0 ? Number(exam.soLanViPhamChoPhep) : 5;

  if (titleEl) titleEl.textContent = exam.tenKyThi || "Bài Thi Chính Thức";
  if (durEl) durEl.textContent = `${exam.thoiGian} phút`;
  if (qEl) qEl.textContent = `${exam.soCauHoi || (exam.cauHoi || []).length} câu`;
  if (allowedEl) allowedEl.textContent = maxAllowed;
  if (rulesMaxEl) rulesMaxEl.textContent = maxAllowed;
  if (rulesNextEl) rulesNextEl.textContent = maxAllowed + 1;

  if (modal) modal.style.display = "flex";
}

// ============================================================================
// 3. VÀO PHÒNG THI TẬP TRUNG & BẬT ĐỒNG HỒ ĐẾM NGƯỢC
// ============================================================================
function enterExamRoom(exam) {
  const isOfficial = isOfficialExamCheck(exam);
  const isAllowReview = isReviewAllowedCheck(exam);
  const isAllowScore = (exam.choXemDiem !== false);

  // CHẶN KHÔNG CHO VÀO PHÒNG THI NẾU ĐÃ LÀM BÀI THI CHÍNH THỨC (Kiểm tra cả bản mới nhất trong availableExams)
  const matchedInList = Array.isArray(availableExams) ? availableExams.find(e => e.maDe === exam.maDe) : null;
  const effectiveDone = !!(exam.daLam || matchedInList?.daLam);
  if (isOfficial && effectiveDone) {
    alert(`⚠️ BẠN ĐÃ HOÀN THÀNH BÀI THI NÀY RỒI!\n\nBài kiểm tra: "${exam.tenKyThi}" là kỳ thi chính thức (chỉ được làm 1 lần duy nhất).\nĐiểm số đã được ghi nhận. Bạn không thể vào làm lại.`);
    return;
  }

  // NẾU LÀ ĐỀ ÔN TẬP ĐÃ LÀM: THÔNG BÁO GHI NHẬN KẾT QUẢ LẦN CUỐI
  const essayCount = getExamEssayCount(exam);
  const essayInfoText = essayCount > 0 ? `\n• Số câu tự luận: ${essayCount} câu.` : '';

  if (isOfficial) {
    // CHẾ ĐỘ THI / KIỂM TRA CHÍNH THỨC: BẬT MODAL NỘI QUY & YÊU CẦU TOÀN MÀN HÌNH
    openStartExamConfirmationModal(exam);
  } else {
    // CHẾ ĐỘ ÔN TẬP / LUYỆN TẬP: KHÔNG ÁP DỤNG GIÁM SÁT THI, HỌC SINH LÀM THOẢI MÁI
    if (exam.daLam) {
      if (!confirm(`Bạn có chắc chắn muốn làm lại bài ôn tập: "${exam.tenKyThi}"?\n• Thời gian: ${exam.thoiGian} phút.\n• Số câu trắc nghiệm: ${exam.soCauHoi || 0} câu.${essayInfoText}\n• Chế độ: Ôn tập (Được làm lại nhiều lần).\n• LƯU Ý QUAN TRỌNG: Kết quả nộp bài sẽ ghi nhận lần làm bài cuối cùng này!`)) {
        return;
      }
    } else {
      const scoreText = isAllowScore ? "Hiện điểm ngay khi nộp" : "Khóa xem điểm (GV công bố sau)";
      if (!confirm(`Bạn có chắc chắn muốn bắt đầu làm bài ôn tập: "${exam.tenKyThi}"?\n• Thời gian: ${exam.thoiGian} phút.\n• Số câu trắc nghiệm: ${exam.soCauHoi || 0} câu.${essayInfoText}\n• Chế độ: Ôn tập / Luyện tập (Làm nhiều lần, tự do tra cứu).\n• Chế độ xem điểm: ${scoreText}.`)) {
        return;
      }
    }
    proceedIntoExamRoom(exam, false);
    autoPatchMissingExamImages([exam]);
  }
}

// Bắt đầu vào phòng thi chính thức
function proceedIntoExamRoom(exam, isProctoring = false) {
  // ==========================================================================
  // ĐẢO VỊ TRÍ CÂU HỎI RANDOM CHO MỖI HỌC SINH:
  // - Phần I (Trắc nghiệm nhiều lựa chọn): ĐẢO NGẪU NHIÊN
  // - Phần II (Trắc nghiệm đúng/sai): ĐẢO NGẪU NHIÊN
  // - Đảo riêng biệt từng phần, không trộn lẫn Phần I sang Phần II
  // - Phần III (Tự luận): KHÔNG ĐẢO, giữ nguyên thứ tự
  // ==========================================================================
  const rawQuestions = JSON.parse(JSON.stringify(exam.cauHoi || []));
  const rawPart1 = rawQuestions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const rawPart2 = rawQuestions.filter(q => q.loaiCauHoi === "true_false");
  const rawPartSa = rawQuestions.filter(q => q.loaiCauHoi === "short_answer");

  const shuffledPart1 = shuffleArray(rawPart1);
  const shuffledPart2 = shuffleArray(rawPart2);
  const shuffledPartSa = shuffleArray(rawPartSa);

  // Đánh số thứ tự hiển thị tuần tự cho học sinh
  let runningIndex = 1;
  shuffledPart1.forEach(q => {
    q.displayIndex = runningIndex++;
  });
  shuffledPart2.forEach(q => {
    q.displayIndex = runningIndex++;
  });
  shuffledPartSa.forEach(q => {
    q.displayIndex = runningIndex++;
  });

  const finalExamQuestions = [...shuffledPart1, ...shuffledPart2, ...shuffledPartSa];

  // Tạo đối tượng phiên thi riêng của học sinh (Tự luận giữ nguyên 100%)
  activeExam = {
    ...exam,
    cauHoi: finalExamQuestions
  };

  examStartTime = new Date();
  isSubmittingExam = false;
  studentAnswers = {};
  studentEssayAnswers = {};
  lastExamResult = null;

  // Chuyển view
  document.getElementById("viewExamList").style.display = "none";
  document.getElementById("viewExamRoom").style.display = "flex";

  // Cuộn ngay lập tức về đỉnh trang để học sinh bắt đầu làm từ Câu 1
  const scrollToTopExam = () => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    const room = document.getElementById("viewExamRoom");
    if (room) room.scrollTop = 0;
    const qContainer = document.getElementById("examQuestionsContainer");
    if (qContainer) qContainer.scrollTop = 0;
  };
  scrollToTopExam();

  // Cập nhật thông tin phòng thi
  const isOfficial = isOfficialExamCheck(exam);
  const activeTag = document.getElementById("roomExamActiveTag") || document.querySelector(".exam-active-tag");
  if (activeTag) {
    if (isOfficial) {
      activeTag.className = "exam-active-tag exam-mode";
      activeTag.innerHTML = `🔴 Đang thi`;
    } else {
      activeTag.className = "exam-active-tag review-mode";
      activeTag.innerHTML = `🟢 Đang ôn luyện`;
    }
  }
  document.getElementById("roomExamTitle").textContent = exam.tenKyThi;
  document.getElementById("roomExamCode").textContent = exam.maDe;

  // Khởi động đồng hồ đếm ngược
  startCountdownTimer(exam.thoiGian);

  // Render câu hỏi đề thi
  renderExamQuestions(exam.cauHoi || [], exam.tuLuan);

  // Render bảng điều hướng câu hỏi (Palette)
  renderQuestionPalette(exam.cauHoi || [], exam.tuLuan);

  // Kích hoạt giám sát thi nếu là bài thi chính thức
  if (isProctoring) {
    const maxAllowed = exam.soLanViPhamChoPhep || 5;
    startProctoringListeners(maxAllowed);
  } else {
    stopProctoringListeners();
  }

  // Đảm bảo cuộn về đỉnh sau khi toàn bộ câu hỏi và layout DOM đã được dựng xong
  requestAnimationFrame(scrollToTopExam);
  setTimeout(scrollToTopExam, 100);

  const modeToastText = isProctoring 
    ? `Chế độ Thi chính thức (Giám sát toàn màn hình). Cho phép cảnh báo tối đa ${exam.soLanViPhamChoPhep || 5} lần vi phạm.`
    : `Chế độ Ôn tập. Chúc bạn làm bài đạt kết quả cao!`;
  showToast("Bắt đầu làm bài", modeToastText, isProctoring ? "warning" : "info", 5000);
}

// Đồng hồ đếm ngược (Countdown Timer)
function startCountdownTimer(minutes) {
  if (timerInterval) clearInterval(timerInterval);

  remainingSeconds = minutes * 60;
  const timerBox = document.getElementById("timerBox");
  const minEl = document.getElementById("timerMinutes");
  const secEl = document.getElementById("timerSeconds");

  timerBox.className = "countdown-timer-box"; // reset styles

  function updateDisplay() {
    const m = Math.floor(remainingSeconds / 60);
    const s = remainingSeconds % 60;
    minEl.textContent = String(m).padStart(2, "0");
    secEl.textContent = String(s).padStart(2, "0");

    // Cảnh báo khi còn dưới 5 phút
    if (remainingSeconds <= 300 && remainingSeconds > 60) {
      if (!timerBox.classList.contains("warning")) {
        timerBox.classList.add("warning");
        showToast("Sắp hết giờ!", "Thời gian làm bài chỉ còn dưới 5 phút, hãy kiểm tra lại bài làm!", "warning", 5000);
      }
    }

    // Cảnh báo khẩn cấp khi còn dưới 1 phút (Nhấp nháy đỏ)
    if (remainingSeconds <= 60 && remainingSeconds > 0) {
      if (!timerBox.classList.contains("danger")) {
        timerBox.classList.remove("warning");
        timerBox.classList.add("danger");
        showToast("Khẩn cấp!", "Còn 1 phút cuối cùng! Hệ thống sẽ tự động nộp bài khi hết giờ.", "error", 6000);
      }
    }

    // Khi hết giờ -> Tự động nộp bài
    if (remainingSeconds <= 0) {
      clearInterval(timerInterval);
      showToast("Hết giờ làm bài!", "Hệ thống đang tự động nộp bài của bạn...", "warning", 3000);
      submitStudentExam(true);
    }

    remainingSeconds--;
  }

  updateDisplay();
  timerInterval = setInterval(updateDisplay, 1000);
}

// ============================================================================
// 4. RENDER CÂU HỎI PHẦN I, PHẦN II, PHẦN III TRONG PHÒNG THI
// ============================================================================
function getExamEssayQuestions(essayData) {
  if (!essayData) return [];
  if (Array.isArray(essayData.danhSachCauHoi) && essayData.danhSachCauHoi.length > 0) {
    return essayData.danhSachCauHoi;
  }
  if (essayData.noiDung && essayData.noiDung.trim()) {
    return [{ id: 1, noiDung: essayData.noiDung.trim(), diem: 0 }];
  }
  return [];
}

function renderExamQuestions(questions, essayData) {
  const container = document.getElementById("examQuestionsContainer");
  container.innerHTML = "";

  const essayList = getExamEssayQuestions(essayData);

  if (questions.length === 0 && essayList.length === 0 && (!essayData || !essayData.linkForm)) {
    container.innerHTML = `<div class="exam-q-card"><p>Đề thi này chưa có nội dung câu hỏi.</p></div>`;
    return;
  }

  const part1Questions = questions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const part2Questions = questions.filter(q => q.loaiCauHoi === "true_false");
  const partSaQuestions = questions.filter(q => q.loaiCauHoi === "short_answer");

  // ==========================================
  // PHẦN I: TRẮC NGHIỆM NHIỀU LỰA CHỌN
  // ==========================================
  if (part1Questions.length > 0) {
    const p1Hdr = document.createElement("div");
    p1Hdr.className = "student-section-header part-1";
    p1Hdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">PHẦN I: CÂU HỎI TRẮC NGHIỆM NHIỀU LỰA CHỌN</div>
        <div class="section-hdr-desc">Thí sinh chọn 1 phương án đúng duy nhất trong 4 lựa chọn (A, B, C, D)</div>
      </div>
      <div class="section-hdr-badge">${part1Questions.length} câu</div>
    `;
    container.appendChild(p1Hdr);

    part1Questions.forEach((q, idx) => {
      const qId = q.id;
      const displayNum = q.displayIndex || (idx + 1);
      const card = document.createElement("div");
      card.className = "exam-q-card";
      card.id = `q_card_${qId}`;
      const qPoints = q.diem !== undefined ? q.diem : 1;

      card.innerHTML = `
        <div class="exam-q-header">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span class="q-badge-num">Câu ${displayNum}</span>
            <span class="q-badge-points">${qPoints} điểm</span>
          </div>
          <span class="q-badge-type">Trắc nghiệm 4 lựa chọn</span>
        </div>
        <div class="exam-q-title">${q.noiDung}</div>
        ${renderStudentMcCard(q, qId)}
      `;
      container.appendChild(card);
    });
  }

  // ==========================================
  // PHẦN II: TRẮC NGHIỆM ĐÚNG / SAI
  // ==========================================
  if (part2Questions.length > 0) {
    const p2Hdr = document.createElement("div");
    p2Hdr.className = "student-section-header part-2";
    p2Hdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">PHẦN II: CÂU HỎI TRẮC NGHIỆM ĐÚNG / SAI</div>
        ${(activeExam?.cauHinhDiemDungSai === "chia_deu" || activeExam?.duLieuDe?.cauHinhDiemDungSai === "chia_deu") ? '<div class="section-hdr-desc">Thí sinh trả lời Đúng hoặc Sai cho từng ý (Điểm câu hỏi được chia đều cho các ý)</div>' : '<div class="section-hdr-desc">Thí sinh trả lời Đúng hoặc Sai cho từng ý a), b), c), d) theo thang điểm Bộ GD&ĐT</div>'}
      </div>
      <div class="section-hdr-badge">${part2Questions.length} câu</div>
    `;
    container.appendChild(p2Hdr);

    part2Questions.forEach((q, idx) => {
      const qId = q.id;
      const displayNum = q.displayIndex || (part1Questions.length + idx + 1);
      const card = document.createElement("div");
      card.className = "exam-q-card";
      card.id = `q_card_${qId}`;
      const qPoints = q.diem !== undefined ? q.diem : 1;

      card.innerHTML = `
        <div class="exam-q-header">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span class="q-badge-num">Câu ${displayNum}</span>
            <span class="q-badge-points">${qPoints} điểm</span>
          </div>
          <span class="q-badge-type">Trắc nghiệm Đúng / Sai</span>
        </div>
        <div class="exam-q-title">${q.noiDung}</div>
        ${renderStudentTfCard(q, qId)}
      `;
      container.appendChild(card);
    });
  }

  // ==========================================
  // PHẦN III: CÂU HỎI TRẢ LỜI NGẮN
  // ==========================================
  if (partSaQuestions.length > 0) {
    const pSaHdr = document.createElement("div");
    pSaHdr.className = "student-section-header part-sa";
    pSaHdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">PHẦN III: CÂU HỎI TRẮC NGHIỆM TRẢ LỜI NGẮN</div>
        <div class="section-hdr-desc">Thí sinh điền ngắn gọn đáp án (số hoặc cụm từ ngắn) vào ô trả lời bên dưới mỗi câu hỏi</div>
      </div>
      <div class="section-hdr-badge">${partSaQuestions.length} câu</div>
    `;
    container.appendChild(pSaHdr);

    partSaQuestions.forEach((q, idx) => {
      const qId = q.id;
      const displayNum = q.displayIndex || (part1Questions.length + part2Questions.length + idx + 1);
      const card = document.createElement("div");
      card.className = "exam-q-card";
      card.id = `q_card_${qId}`;
      const qPoints = q.diem !== undefined ? q.diem : 0.5;

      card.innerHTML = `
        <div class="exam-q-header">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span class="q-badge-num">Câu ${displayNum}</span>
            <span class="q-badge-points" style="background: #fffbeb; color: #b45309; border-color: #fde68a;">${qPoints} điểm</span>
          </div>
          <span class="q-badge-type" style="background: #fef3c7; color: #b45309; border-color: #fde68a;">Trả lời ngắn</span>
        </div>
        <div class="exam-q-title">${escapeHtml(q.noiDung)}</div>
        ${renderStudentShortAnswerCard(q, qId)}
      `;
      container.appendChild(card);
    });
  }

  // ==========================================
  // PHẦN TỰ LUẬN
  // ==========================================
  if (essayList.length > 0 || (essayData && essayData.linkForm)) {
    const essayPartLabel = partSaQuestions.length > 0 ? "PHẦN IV" : "PHẦN III";
    const p3Hdr = document.createElement("div");
    p3Hdr.className = "student-section-header part-3";
    p3Hdr.id = "studentPart3Header";
    p3Hdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">${essayPartLabel}: CÂU HỎI TỰ LUẬN</div>
        <div class="section-hdr-desc">Thí sinh đọc kỹ đề bài và nhập trực tiếp câu trả lời / lời giải vào các ô văn bản bên dưới</div>
      </div>
      <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
        <button type="button" class="btn-toggle-all-peep" id="btnToggleAllPeep" title="Bật/Tắt chống nhìn trộm cho toàn bộ câu tự luận">
          <span class="all-peep-icon">🙈</span> <span class="all-peep-text">Chống nhìn trộm: BẬT</span>
        </button>
        <div class="section-hdr-badge">${essayList.length > 0 ? essayList.length + ' câu' : 'Tự luận'}</div>
      </div>
    `;
    container.appendChild(p3Hdr);

    essayList.forEach((item, idx) => {
      const essayId = item.id || (idx + 1);
      const card = document.createElement("div");
      card.className = "student-essay-card";
      card.id = `essay_card_${essayId}`;

      const savedAnswer = studentEssayAnswers[essayId] || "";
      const pointBadge = (item.diem !== undefined && item.diem !== null && Number(item.diem) > 0)
        ? `<span class="q-badge-points" style="background: #ecfdf5; color: #047857; border-color: #a7f3d0;">${item.diem} điểm</span>`
        : '';

      card.innerHTML = `
        <div class="exam-q-header">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span class="q-badge-num">Câu ${essayId}</span>
            ${pointBadge}
          </div>
          <span class="q-badge-type">Tự luận</span>
        </div>
        <div class="exam-q-title" style="white-space: normal !important; line-height: 1.55;">
          ${renderEssayContentWithImage(item.noiDung, item.hinhAnh, item.viTriHinhAnh, essayId, { lightboxHandler: "window.openStudentImageModal && window.openStudentImageModal(this.src, 'Hình minh họa Câu " + essayId + " (Tự luận)')" })}
        </div>
        <div class="student-essay-textarea-wrap">
          <div class="student-essay-privacy-bar">
            <span class="essay-privacy-badge is-shielded" id="privacy_badge_${essayId}">
              <span class="badge-icon">🙈</span> <span>Đang chống nhìn trộm</span>
            </span>
            <button type="button" class="btn-essay-eye-toggle" id="btn_essay_eye_${essayId}" data-essay-id="${essayId}" title="Bấm để Hiện rõ/Che lại bài làm hoặc nhấn giữ để xem nhanh">
              <span class="eye-icon">👁️</span> <span class="eye-label">Xem lại bài (Hiện rõ)</span>
            </button>
          </div>
          <textarea class="student-essay-textarea anti-peep-mode" id="essay_textarea_${essayId}" data-essay-id="${essayId}" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="Nhập bài làm tự luận của bạn cho câu ${essayId} tại đây...">${savedAnswer}</textarea>
          <div class="student-essay-meta-row">
            <span class="essay-privacy-hint">🔒 Chữ gạch giữa & thu nhỏ để chống nhìn trộm. Bấm nút mắt 👁️ (hoặc nhấn giữ) để đọc lại rõ.</span>
            <span class="essay-word-counter" id="essay_word_counter_${essayId}">0 từ (0 ký tự)</span>
          </div>
        </div>
      `;
      container.appendChild(card);
    });

    if (essayData && essayData.linkForm) {
      const formCard = document.createElement("div");
      formCard.className = "essay-section-card";
      formCard.style.marginTop = "1rem";
      formCard.innerHTML = `
        <span class="essay-tag" style="background: #059669;">Biểu Mẫu Tự Luận Bổ Sung</span>
        <p style="font-size: 0.9rem; color: #cbd5e1; margin-bottom: 0.85rem; margin-top: 0.5rem;">
          Giáo viên có đính kèm thêm biểu mẫu nộp bài Google Form. Vui lòng bấm vào liên kết dưới nếu được yêu cầu:
        </p>
        <a href="${essayData.linkForm}" target="_blank" rel="noopener" class="btn-open-googleform">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          <span>Mở Biểu Mẫu Tự Luận (Google Form) ↗</span>
        </a>
      `;
      container.appendChild(formCard);
    }
  }

  // Bắt sự kiện chọn đáp án trắc nghiệm & nhập tự luận
  attachStudentAnswerEvents();
}

// 4 Lựa chọn
function renderStudentMcCard(q, qId) {
  const options = q.luaChon || [];
  let html = `<div class="student-options-group">`;
  options.forEach(opt => {
    const hasImg = !!opt.hinhAnh;
    const cleanNoiDung = (opt.noiDung || "").trim();
    const imgHtml = hasImg ? `
      <div class="student-opt-img-wrap" style="display: inline-flex; align-items: center; margin: 0 4px; vertical-align: middle;">
        <img src="${opt.hinhAnh}" alt="Ảnh phương án ${opt.key}" class="student-opt-thumb" style="max-height: 48px; max-width: 140px; object-fit: contain; border-radius: 4px; border: 1.5px solid #cbd5e1; background: #ffffff; padding: 2px; cursor: zoom-in;" onclick="event.stopPropagation(); window.openStudentImageModal && window.openStudentImageModal(this.src, 'Hình phương án ${opt.key} (Câu ${qId})')" title="Bấm vào để xem ảnh lớn hơn">
      </div>
    ` : '';
    html += `
      <label class="student-option-label" data-qid="${qId}" style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
        <input type="radio" name="ans_mc_${qId}" value="${opt.key}">
        <span class="opt-key-circle" style="flex-shrink: 0;">${opt.key}</span>
        ${imgHtml}
        ${cleanNoiDung ? `<span class="student-opt-text">${escapeHtml(cleanNoiDung)}</span>` : ''}
      </label>
    `;
  });
  html += `</div>`;
  return html;
}

// Đúng / Sai nhiều ý
function renderStudentTfCard(q, qId) {
  const subItems = q.y || [];
  let html = `
    <div class="student-tf-table-wrap">
      <table class="student-tf-table">
        <thead>
          <tr>
            <th style="width: 38px;">Ý</th>
            <th>Nội dung nhận định</th>
            <th style="width: 70px; text-align: center;">Đúng</th>
            <th style="width: 70px; text-align: center;">Sai</th>
          </tr>
        </thead>
        <tbody>
  `;

  subItems.forEach(sub => {
    html += `
      <tr>
        <td class="tf-sub-key">${sub.key})</td>
        <td>${sub.noiDung}</td>
        <td class="tf-radio-cell">
          <input type="radio" name="ans_tf_${qId}_${sub.key}" value="true" data-qid="${qId}" data-key="${sub.key}">
        </td>
        <td class="tf-radio-cell">
          <input type="radio" name="ans_tf_${qId}_${sub.key}" value="false" data-qid="${qId}" data-key="${sub.key}">
        </td>
      </tr>
    `;
  });

  html += `</tbody></table></div>`;
  return html;
}

// Trả lời ngắn (HS nhập đáp án ngắn)
function renderStudentShortAnswerCard(q, qId) {
  const savedVal = (studentAnswers && studentAnswers[qId] && typeof studentAnswers[qId] === "string") ? studentAnswers[qId] : "";
  const hasImg = !!q.hinhAnh;
  const isManual = q.cheDoCham === "thu_cong";
  return `
    ${hasImg ? `
      <div style="text-align: center; margin: 0.65rem 0; background: #f8fafc; border-radius: 8px; padding: 6px; border: 1.5px solid #e2e8f0;">
        <img src="${q.hinhAnh}" alt="Hình minh họa Câu ${qId}" style="max-height: 240px; max-width: 100%; border-radius: 6px; object-fit: contain; cursor: zoom-in;" onclick="window.openStudentImageModal && window.openStudentImageModal(this.src, 'Hình minh họa Câu ${qId}')" title="Bấm vào để phóng to hình ảnh">
      </div>
    ` : ''}
    <div class="student-sa-input-wrap" ${isManual ? 'style="background: #f0fdfa; border-color: #99f6e4;"' : ''}>
      <label for="sa_input_${qId}" style="font-size: 0.85rem; font-weight: 700; color: ${isManual ? '#0f766e' : '#92400e'}; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
        <span>${isManual ? '✍️ Nhập câu trả lời của bạn (Giáo viên sẽ chấm trực tiếp):' : '✍️ Nhập câu trả lời ngắn của bạn:'}</span>
      </label>
      <input type="text" id="sa_input_${qId}" class="student-sa-input ${savedVal.trim() ? 'is-filled' : ''}" data-qid="${qId}" value="${escapeHtml(savedVal)}" placeholder="${isManual ? 'Gõ câu trả lời của bạn vào đây...' : 'Gõ đáp án ngắn vào đây (VD: 12.5, 20, CPU...)'}" spellcheck="false" autocomplete="off" autocapitalize="off">
    </div>
  `;
}

// Bắt sự kiện người dùng chọn đáp án & nhập tự luận
function attachStudentAnswerEvents() {
  // Câu Trả Lời Ngắn
  document.querySelectorAll(".student-sa-input").forEach(inp => {
    inp.addEventListener("input", (e) => {
      const qId = e.target.dataset.qid;
      const val = e.target.value;
      studentAnswers[qId] = val;
      if (val.trim().length > 0) {
        e.target.classList.add("is-filled");
        markPaletteAnswered(qId, true);
      } else {
        e.target.classList.remove("is-filled");
        markPaletteAnswered(qId, false);
      }
    });
  });
  // Trắc nghiệm 4 lựa chọn
  document.querySelectorAll(".student-option-label input[type='radio']").forEach(radio => {
    radio.addEventListener("change", (e) => {
      const qId = e.target.closest(".student-option-label").dataset.qid;
      const val = e.target.value;

      // Lưu câu trả lời
      studentAnswers[qId] = val;

      // Style highlight
      const group = e.target.closest(".student-options-group");
      group.querySelectorAll(".student-option-label").forEach(l => l.classList.remove("is-selected"));
      e.target.closest(".student-option-label").classList.add("is-selected");

      // Cập nhật bảng câu hỏi (Palette)
      markPaletteAnswered(qId, true);
    });
  });

  // Âm thanh phản hồi tương tác nhẹ nhàng khi click chọn đáp án 4 lựa chọn
  document.querySelectorAll(".student-option-label").forEach(label => {
    label.addEventListener("click", () => {
      playOptionSelectSound();
    });
  });

  // Đúng / Sai
  document.querySelectorAll(".tf-radio-cell input[type='radio']").forEach(radio => {
    radio.addEventListener("change", (e) => {
      const qId = e.target.dataset.qid;
      const subKey = e.target.dataset.key;
      const val = e.target.value === "true";

      if (!studentAnswers[qId] || typeof studentAnswers[qId] !== "object") {
        studentAnswers[qId] = {};
      }
      studentAnswers[qId][subKey] = val;

      // Kiểm tra xem đã làm đủ các ý của câu này chưa
      const qObj = (activeExam.cauHoi || []).find(q => (q.id || 0) == qId);
      const subItems = (qObj && qObj.y) ? qObj.y : [];
      const userAns = studentAnswers[qId] || {};
      const isAllSubAnswered = subItems.length > 0 && subItems.every(s => userAns[s.key] !== undefined && userAns[s.key] !== null);

      markPaletteAnswered(qId, isAllSubAnswered);
    });

    // Âm thanh phản hồi tương tác nhẹ nhàng khi click chọn Đúng/Sai
    radio.addEventListener("click", () => {
      playOptionSelectSound();
    });
  });

  // Tự luận: Học sinh gõ bài làm
  document.querySelectorAll(".student-essay-textarea").forEach(textarea => {
    // Tắt triệt để kiểm tra chính tả của trình duyệt (gạch lượn sóng màu đỏ)
    textarea.spellcheck = false;
    textarea.setAttribute("spellcheck", "false");
    textarea.setAttribute("autocomplete", "off");
    textarea.setAttribute("autocorrect", "off");
    textarea.setAttribute("autocapitalize", "off");

    const essayId = textarea.dataset.essayId;
    const counterEl = document.getElementById(`essay_word_counter_${essayId}`);

    const handleInput = () => {
      const content = textarea.value.trim();
      studentEssayAnswers[essayId] = textarea.value;

      const words = content ? content.split(/\s+/).filter(Boolean).length : 0;
      const chars = textarea.value.length;
      if (counterEl) {
        counterEl.textContent = `${words} từ (${chars} ký tự)`;
      }

      markPaletteEssayAnswered(essayId, content.length > 0);
    };

    textarea.addEventListener("input", handleInput);
    if (textarea.value) {
      handleInput();
    }
  });

  // ==========================================================================
  // CHỐNG NHÌN TRỘM BÀI LÀM TỰ LUẬN (ANTI-PEEP PRIVACY TOGGLE)
  // ==========================================================================
  // Nút con mắt từng câu: Bật/Tắt chế độ gạch giữa + chữ nhỏ chống nhìn trộm
  document.querySelectorAll(".btn-essay-eye-toggle").forEach(btn => {
    const essayId = btn.dataset.essayId;
    const textarea = document.getElementById(`essay_textarea_${essayId}`);
    const badge = document.getElementById(`privacy_badge_${essayId}`);
    const iconSpan = btn.querySelector(".eye-icon");
    const labelSpan = btn.querySelector(".eye-label");

    const setClearMode = (isClear) => {
      if (!textarea) return;
      if (isClear) {
        textarea.classList.remove("anti-peep-mode");
        textarea.classList.add("clear-mode");
        btn.classList.add("is-revealed");
        if (iconSpan) iconSpan.textContent = "🙈";
        if (labelSpan) labelSpan.textContent = "Bật chống nhìn trộm";
        if (badge) {
          badge.className = "essay-privacy-badge is-clear";
          badge.innerHTML = `<span class="badge-icon">👁️</span> <span>Đang hiện rõ</span>`;
        }
      } else {
        textarea.classList.remove("clear-mode");
        textarea.classList.add("anti-peep-mode");
        btn.classList.remove("is-revealed");
        if (iconSpan) iconSpan.textContent = "👁️";
        if (labelSpan) labelSpan.textContent = "Xem lại bài (Hiện rõ)";
        if (badge) {
          badge.className = "essay-privacy-badge is-shielded";
          badge.innerHTML = `<span class="badge-icon">🙈</span> <span>Đang chống nhìn trộm</span>`;
        }
      }
    };

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const currentlyClear = textarea && textarea.classList.contains("clear-mode");
      setClearMode(!currentlyClear);
    });
  });

  // Nút tổng ở header Phần III: Bật/Tắt chống nhìn trộm cho toàn bộ câu tự luận
  const btnToggleAll = document.getElementById("btnToggleAllPeep");
  if (btnToggleAll) {
    let allPeepActive = true;
    btnToggleAll.addEventListener("click", () => {
      allPeepActive = !allPeepActive;
      const icon = btnToggleAll.querySelector(".all-peep-icon");
      const text = btnToggleAll.querySelector(".all-peep-text");
      if (allPeepActive) {
        btnToggleAll.style.background = "#065f46";
        if (icon) icon.textContent = "🙈";
        if (text) text.textContent = "Chống nhìn trộm: BẬT";
      } else {
        btnToggleAll.style.background = "#2563eb";
        if (icon) icon.textContent = "👁️";
        if (text) text.textContent = "Hiện rõ tất cả: BẬT";
      }

      document.querySelectorAll(".btn-essay-eye-toggle").forEach(b => {
        const eid = b.dataset.essayId;
        const ta = document.getElementById(`essay_textarea_${eid}`);
        const bd = document.getElementById(`privacy_badge_${eid}`);
        const ic = b.querySelector(".eye-icon");
        const lb = b.querySelector(".eye-label");
        if (!ta) return;
        if (!allPeepActive) {
          ta.classList.remove("anti-peep-mode");
          ta.classList.add("clear-mode");
          b.classList.add("is-revealed");
          if (ic) ic.textContent = "🙈";
          if (lb) lb.textContent = "Bật chống nhìn trộm";
          if (bd) {
            bd.className = "essay-privacy-badge is-clear";
            bd.innerHTML = `<span class="badge-icon">👁️</span> <span>Đang hiện rõ</span>`;
          }
        } else {
          ta.classList.remove("clear-mode");
          ta.classList.add("anti-peep-mode");
          b.classList.remove("is-revealed");
          if (ic) ic.textContent = "👁️";
          if (lb) lb.textContent = "Xem lại bài (Hiện rõ)";
          if (bd) {
            bd.className = "essay-privacy-badge is-shielded";
            bd.innerHTML = `<span class="badge-icon">🙈</span> <span>Đang chống nhìn trộm</span>`;
          }
        }
      });
    });
  }
}

// ============================================================================
// 5. BẢNG ĐIỀU HƯỚNG CÂU HỎI (PALETTE)
// ============================================================================
// Quản lý Drawer Bảng câu hỏi trên thiết bị di động (Mobile Bottom Sheet)
function openMobilePalette() {
  const paletteCol = document.getElementById("examPaletteCol");
  const paletteBackdrop = document.getElementById("paletteBackdrop");
  if (paletteCol) paletteCol.classList.add("is-open-mobile");
  if (paletteBackdrop) paletteBackdrop.classList.add("is-open");
  document.body.classList.add("palette-modal-open");
}

function closeMobilePalette() {
  const paletteCol = document.getElementById("examPaletteCol");
  const paletteBackdrop = document.getElementById("paletteBackdrop");
  if (paletteCol) paletteCol.classList.remove("is-open-mobile");
  if (paletteBackdrop) paletteBackdrop.classList.remove("is-open");
  document.body.classList.remove("palette-modal-open");
}

function renderQuestionPalette(questions, essayData) {
  const grid = document.getElementById("paletteGrid");
  grid.innerHTML = "";

  const part1Questions = questions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const part2Questions = questions.filter(q => q.loaiCauHoi === "true_false");
  const partSaQuestions = questions.filter(q => q.loaiCauHoi === "short_answer");
  const essayList = getExamEssayQuestions(essayData || (activeExam ? activeExam.tuLuan : null));

  // 1. Render câu hỏi Phần I
  if (part1Questions.length > 0) {
    if (part2Questions.length > 0 || partSaQuestions.length > 0 || essayList.length > 0) {
      const title = document.createElement("div");
      title.className = "palette-section-title";
      title.textContent = "Phần I: Trắc nghiệm";
      grid.appendChild(title);
    }
    part1Questions.forEach((q, idx) => {
      const qId = q.id;
      const displayNum = q.displayIndex || (idx + 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-btn";
      btn.id = `palette_btn_${qId}`;
      btn.textContent = displayNum;
      btn.title = `Câu hỏi trắc nghiệm số ${displayNum}`;
      btn.addEventListener("click", () => {
        closeMobilePalette();
        const targetCard = document.getElementById(`q_card_${qId}`);
        if (targetCard) targetCard.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      grid.appendChild(btn);
    });
  }

  // 2. Render câu hỏi Phần II
  if (part2Questions.length > 0) {
    if (part1Questions.length > 0 || partSaQuestions.length > 0 || essayList.length > 0) {
      const title = document.createElement("div");
      title.className = "palette-section-title";
      title.textContent = "Phần II: Đúng/Sai";
      grid.appendChild(title);
    }
    part2Questions.forEach((q, idx) => {
      const qId = q.id;
      const displayNum = q.displayIndex || (part1Questions.length + idx + 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-btn";
      btn.id = `palette_btn_${qId}`;
      btn.textContent = displayNum;
      btn.title = `Câu hỏi Đúng/Sai số ${displayNum}`;
      btn.addEventListener("click", () => {
        closeMobilePalette();
        const targetCard = document.getElementById(`q_card_${qId}`);
        if (targetCard) targetCard.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      grid.appendChild(btn);
    });
  }

  // 2.5. Render câu hỏi Phần III (Trả lời ngắn)
  if (partSaQuestions.length > 0) {
    const title = document.createElement("div");
    title.className = "palette-section-title";
    title.textContent = "Phần III: Trả lời ngắn";
    grid.appendChild(title);

    partSaQuestions.forEach((q, idx) => {
      const qId = q.id;
      const displayNum = q.displayIndex || (part1Questions.length + part2Questions.length + idx + 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-btn";
      btn.id = `palette_btn_${qId}`;
      btn.textContent = displayNum;
      btn.title = `Câu hỏi Trả lời ngắn số ${displayNum}`;
      btn.addEventListener("click", () => {
        closeMobilePalette();
        const targetCard = document.getElementById(`q_card_${qId}`);
        if (targetCard) {
          targetCard.scrollIntoView({ behavior: "smooth", block: "start" });
          const inp = targetCard.querySelector("input.student-sa-input");
          if (inp) inp.focus();
        }
      });
      grid.appendChild(btn);
    });
  }

  // 3. Render câu hỏi Tự luận
  if (essayList.length > 0) {
    const title = document.createElement("div");
    title.className = "palette-section-title";
    title.textContent = partSaQuestions.length > 0 ? "Phần IV: Tự luận" : "Phần III: Tự luận";
    grid.appendChild(title);

    essayList.forEach((item, idx) => {
      const essayId = item.id || (idx + 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-btn palette-essay";
      btn.id = `palette_essay_btn_${essayId}`;
      btn.textContent = `TL ${essayId}`;
      btn.title = `Câu tự luận số ${essayId}`;
      btn.addEventListener("click", () => {
        closeMobilePalette();
        const targetCard = document.getElementById(`essay_card_${essayId}`);
        if (targetCard) {
          targetCard.scrollIntoView({ behavior: "smooth", block: "start" });
          const ta = targetCard.querySelector("textarea");
          if (ta) ta.focus();
        }
      });
      grid.appendChild(btn);
    });
  }

  updatePaletteProgress();
}

function markPaletteAnswered(qId, isAnswered) {
  const btn = document.getElementById(`palette_btn_${qId}`);
  if (btn) {
    if (isAnswered) btn.classList.add("answered");
    else btn.classList.remove("answered");
  }
  updatePaletteProgress();
}

function markPaletteEssayAnswered(essayId, isAnswered) {
  const btn = document.getElementById(`palette_essay_btn_${essayId}`);
  if (btn) {
    if (isAnswered) btn.classList.add("answered");
    else btn.classList.remove("answered");
  }
  updatePaletteProgress();
}

function updatePaletteProgress() {
  const status = checkExamCompletionStatus();
  const total = status.totalQuestionsCount;
  const answered = status.fullyAnsweredCount;

  const progressEl = document.getElementById("answeredCountText");
  if (progressEl) {
    progressEl.textContent = `Đã làm: ${answered} / ${total} câu`;
  }

  const mobileBadge = document.getElementById("mobileAnsweredBadge");
  if (mobileBadge) {
    mobileBadge.textContent = `${answered}/${total}`;
  }
}

/**
 * Kiểm tra trạng thái hoàn thành tất cả các câu hỏi và các phần trong bài thi
 */
function checkExamCompletionStatus() {
  const questions = (activeExam && activeExam.cauHoi) ? activeExam.cauHoi : [];
  const essayList = getExamEssayQuestions(activeExam ? activeExam.tuLuan : null);
  
  const incompleteItems = [];
  let fullyAnsweredCount = 0;
  const totalQuestionsCount = questions.length + essayList.length;

  const part1Questions = questions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const part2Questions = questions.filter(q => q.loaiCauHoi === "true_false");
  const partSaQuestions = questions.filter(q => q.loaiCauHoi === "short_answer");

  // 1. Kiểm tra Phần I: Trắc nghiệm 4 lựa chọn
  part1Questions.forEach((q, idx) => {
    const qId = q.id;
    const displayNum = q.displayIndex || (idx + 1);
    const userAns = studentAnswers[qId];

    if (!userAns || typeof userAns !== "string" || !userAns.trim()) {
      incompleteItems.push({
        type: "mc",
        qId: qId,
        cardId: `q_card_${qId}`,
        title: `Phần I - Câu ${displayNum}`,
        description: "Chưa chọn đáp án (A, B, C, D)",
        sectionBadge: "Trắc nghiệm"
      });
    } else {
      fullyAnsweredCount++;
    }
  });

  // 2. Kiểm tra Phần II: Trắc nghiệm Đúng / Sai
  part2Questions.forEach((q, idx) => {
    const qId = q.id;
    const displayNum = q.displayIndex || (part1Questions.length + idx + 1);
    const subItems = q.y || [];
    const userAnsMap = (studentAnswers[qId] && typeof studentAnswers[qId] === "object") ? studentAnswers[qId] : {};
    const missingKeys = [];

    subItems.forEach(sub => {
      if (userAnsMap[sub.key] === undefined || userAnsMap[sub.key] === null) {
        missingKeys.push(sub.key);
      }
    });

    if (missingKeys.length > 0) {
      let descText = "";
      if (missingKeys.length === subItems.length) {
        descText = "Chưa chọn ý nào (cần chọn đủ cả 4 ý)";
      } else {
        descText = `Chưa chọn nhận định ý: ${missingKeys.map(k => `"${k}"`).join(", ")}`;
      }

      incompleteItems.push({
        type: "tf",
        qId: qId,
        cardId: `q_card_${qId}`,
        title: `Phần II - Câu ${displayNum} (Đúng / Sai)`,
        description: descText,
        sectionBadge: "Đúng / Sai"
      });
    } else {
      fullyAnsweredCount++;
    }
  });

  // 2.5. Kiểm tra Phần III: Trả lời ngắn
  partSaQuestions.forEach((q, idx) => {
    const qId = q.id;
    const displayNum = q.displayIndex || (part1Questions.length + part2Questions.length + idx + 1);
    const userAns = studentAnswers[qId];

    if (!userAns || typeof userAns !== "string" || !userAns.trim()) {
      incompleteItems.push({
        type: "sa",
        qId: qId,
        cardId: `q_card_${qId}`,
        title: `Phần III - Câu ${displayNum} (Trả lời ngắn)`,
        description: "Chưa nhập câu trả lời ngắn",
        sectionBadge: "Trả lời ngắn"
      });
    } else {
      fullyAnsweredCount++;
    }
  });

  // 3. Kiểm tra Tự luận (nếu đề có câu hỏi tự luận)
  const essayPartText = partSaQuestions.length > 0 ? "Phần IV" : "Phần III";
  essayList.forEach((item, idx) => {
    const essayId = item.id || (idx + 1);
    const ans = studentEssayAnswers[essayId];

    if (!ans || typeof ans !== "string" || !ans.trim()) {
      incompleteItems.push({
        type: "essay",
        qId: essayId,
        cardId: `essay_card_${essayId}`,
        title: `${essayPartText} - Câu tự luận ${essayId}`,
        description: "Chưa nhập nội dung bài làm tự luận",
        sectionBadge: "Tự luận"
      });
    } else {
      fullyAnsweredCount++;
    }
  });

  return {
    isComplete: incompleteItems.length === 0,
    incompleteItems: incompleteItems,
    fullyAnsweredCount: fullyAnsweredCount,
    totalQuestionsCount: totalQuestionsCount,
    unansweredCount: incompleteItems.length
  };
}

/**
 * Hiển thị Hộp thoại Cảnh báo Bắt buộc hoàn thành 100% trước khi nộp
 */
function showIncompleteExamModal(status) {
  const modal = document.getElementById("modalIncompleteExam");
  if (!modal) {
    alert(`CẢNH BÁO: Bạn vẫn còn ${status.unansweredCount} câu chưa hoàn thành!\nQuy định: Bạn bắt buộc phải làm đầy đủ tất cả các câu và các phần mới được nộp bài.`);
    return;
  }

  const badge = document.getElementById("incompleteModalBadge");
  if (badge) {
    badge.textContent = `Còn thiếu ${status.unansweredCount} câu`;
  }

  const listContainer = document.getElementById("incompleteQuestionsList");
  if (listContainer) {
    listContainer.innerHTML = "";
    status.incompleteItems.forEach(item => {
      const row = document.createElement("div");
      row.className = "incomplete-q-row";
      row.style.cssText = `
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0.75rem 1rem;
        background: #ffffff;
        border: 1.5px solid #fecaca;
        border-radius: 10px;
        cursor: pointer;
        transition: all 0.2s ease;
        box-shadow: 0 1px 3px rgba(0,0,0,0.03);
      `;

      row.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 3px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <strong style="color: #0f172a; font-size: 0.92rem;">${item.title}</strong>
            <span style="font-size: 0.7rem; font-weight: 700; padding: 2px 7px; border-radius: 4px; background: #fee2e2; color: #dc2626;">${item.sectionBadge}</span>
          </div>
          <span style="font-size: 0.8rem; color: #dc2626; font-weight: 600;">👉 ${item.description}</span>
        </div>
        <div style="font-size: 0.82rem; font-weight: 700; color: #2563eb; display: flex; align-items: center; gap: 4px; background: #eff6ff; padding: 6px 12px; border-radius: 8px; border: 1px solid #bfdbfe; flex-shrink: 0;">
          <span>Làm ngay</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      `;

      // Hover style
      row.addEventListener("mouseenter", () => {
        row.style.borderColor = "#2563eb";
        row.style.transform = "translateX(4px)";
        row.style.boxShadow = "0 4px 12px rgba(37,99,235,0.15)";
      });
      row.addEventListener("mouseleave", () => {
        row.style.borderColor = "#fecaca";
        row.style.transform = "translateX(0)";
        row.style.boxShadow = "0 1px 3px rgba(0,0,0,0.03)";
      });

      // Bấm vào chuyển thẳng đến câu chưa làm
      row.addEventListener("click", () => {
        modal.style.display = "none";
        if (isProctoringActive) {
          enterFullScreen();
          setTimeout(() => {
            if (!isFullScreenActive() && !isViolationModalShowing) {
              triggerExamViolation("Thoát chế độ toàn màn hình");
            }
          }, 250);
        }
        jumpAndHighlightQuestionCard(item.cardId);
      });

      listContainer.appendChild(row);
    });
  }

  initIncompleteExamModalEvents();
  modal.style.display = "flex";
}

/**
 * Cuộn mượt và highlight câu hỏi cần làm
 */
function jumpAndHighlightQuestionCard(cardId) {
  const card = document.getElementById(cardId);
  if (card) {
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    
    // Thêm hiệu ứng viền đỏ nhấp nháy thu hút sự chú ý
    card.style.transition = "all 0.3s ease";
    card.style.outline = "3px solid #ef4444";
    card.style.boxShadow = "0 0 25px rgba(239, 68, 68, 0.45)";
    
    setTimeout(() => {
      card.style.outline = "";
      card.style.boxShadow = "";
    }, 2800);

    // Nếu là câu tự luận, focus luôn vào textarea
    const textarea = card.querySelector("textarea");
    if (textarea) {
      setTimeout(() => textarea.focus(), 400);
    }
  } else {
    // Nếu không tìm thấy thẻ card id cụ thể, cuộn mượt về khung câu hỏi làm bài
    const qContainer = document.getElementById("examQuestionsContainer");
    if (qContainer) {
      qContainer.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

// ============================================================================
// 6. NỘP BÀI THI & HIỂN THỊ KẾT QUẢ
// ============================================================================
const btnSubmitExam = document.getElementById("btnSubmitExam");

// Hàm đóng modal cảnh báo câu hỏi chưa hoàn thành
function closeIncompleteExamModal() {
  const modal = document.getElementById("modalIncompleteExam");
  if (modal) {
    modal.style.display = "none";
  }
  // BẮT BUỘC: Khi học sinh đóng modal quay lại làm tiếp, lập tức khôi phục toàn màn hình & chống gian lận
  if (isProctoringActive) {
    enterFullScreen();
    setTimeout(() => {
      if (!isFullScreenActive() && !isViolationModalShowing) {
        triggerExamViolation("Thoát chế độ toàn màn hình");
      }
    }, 250);
  }
}
window.closeIncompleteExamModal = closeIncompleteExamModal;

// Hàm quay lại bài làm từ modal: đóng modal và cuộn tới câu chưa làm để thí sinh làm tiếp
function closeIncompleteExamModalAndResume() {
  closeIncompleteExamModal();
  try {
    const status = checkExamCompletionStatus();
    if (status && status.incompleteItems && status.incompleteItems.length > 0) {
      const firstIncomplete = status.incompleteItems[0];
      jumpAndHighlightQuestionCard(firstIncomplete.cardId);
    } else {
      const qContainer = document.getElementById("examQuestionsContainer");
      if (qContainer) {
        qContainer.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  } catch (err) {
    console.warn("Lỗi khi quay lại bài làm:", err);
    const qContainer = document.getElementById("examQuestionsContainer");
    if (qContainer) {
      qContainer.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}
window.closeIncompleteExamModalAndResume = closeIncompleteExamModalAndResume;

// Khởi tạo các sự kiện click cho modal Incomplete Exam
function initIncompleteExamModalEvents() {
  const btnClose = document.getElementById("btnCloseIncompleteModal");
  if (btnClose) {
    btnClose.onclick = closeIncompleteExamModal;
  }
  const btnResume = document.getElementById("btnResumeExamFromModal");
  if (btnResume) {
    btnResume.onclick = closeIncompleteExamModalAndResume;
  }
  const modal = document.getElementById("modalIncompleteExam");
  if (modal) {
    modal.onclick = (e) => {
      if (e.target === modal) {
        closeIncompleteExamModal();
      }
    };
  }
}

// Đăng ký sự kiện khi DOM tải xong hoặc đã sẵn sàng
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initIncompleteExamModalEvents);
} else {
  initIncompleteExamModalEvents();
}

// ============================================================================
// HỘP THOẠI XÁC NHẬN NỘP BÀI (DOM MODAL - BẢO VỆ TOÀN MÀN HÌNH KHÔNG BỊ THU NHỎ)
// ============================================================================
function openConfirmSubmitExamModal(status) {
  const modal = document.getElementById("modalConfirmSubmitExam");
  if (!modal) {
    // Fallback: Nếu không tìm thấy DOM modal, dùng confirm nhưng luôn bảo vệ toàn màn hình khi Cancel
    const confirmMsg = `Bạn đã hoàn thành đầy đủ tất cả ${status.totalQuestionsCount}/${status.totalQuestionsCount} câu hỏi!\nBạn có chắc chắn muốn nộp bài thi ngay bây giờ?`;
    if (confirm(confirmMsg)) {
      submitStudentExam(false);
    } else {
      if (isProctoringActive) {
        enterFullScreen();
        setTimeout(() => {
          if (!isFullScreenActive() && !isViolationModalShowing) {
            triggerExamViolation("Thoát chế độ toàn màn hình khi hủy nộp bài");
          }
        }, 250);
      }
    }
    return;
  }

  // Điền dữ liệu vào modal xác nhận
  const subTitle = document.getElementById("confirmSubmitExamSubtitle");
  if (subTitle) {
    subTitle.textContent = `Bạn đã hoàn thành đầy đủ tất cả ${status.totalQuestionsCount}/${status.totalQuestionsCount} câu hỏi!`;
  }
  const statsText = document.getElementById("confirmSubmitStatsText");
  if (statsText) {
    statsText.textContent = `${status.totalQuestionsCount}/${status.totalQuestionsCount} câu (100% Đầy đủ)`;
  }
  const timeEl = document.getElementById("confirmSubmitTimeRemaining");
  if (timeEl) {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    timeEl.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  initConfirmSubmitExamModalEvents();
  modal.style.display = "flex";
}

function closeConfirmSubmitExamModal() {
  const modal = document.getElementById("modalConfirmSubmitExam");
  if (modal) {
    modal.style.display = "none";
  }
  // QUAN TRỌNG: Khi học sinh nhấn "Hủy / Làm tiếp" hoặc đóng hộp thoại:
  // LẬP TỨC kiểm tra và khôi phục Toàn Màn Hình.
  // Nếu màn hình đang ở trạng thái thu nhỏ -> LẬP TỨC kích hoạt CẢNH BÁO VI PHẠM!
  if (isProctoringActive) {
    enterFullScreen();
    setTimeout(() => {
      if (!isFullScreenActive() && !isViolationModalShowing) {
        triggerExamViolation("Thoát chế độ toàn màn hình khi hủy nộp bài");
      }
    }, 250);
  }
}
window.closeConfirmSubmitExamModal = closeConfirmSubmitExamModal;

function initConfirmSubmitExamModalEvents() {
  const btnCancel = document.getElementById("btnCancelSubmitExam");
  if (btnCancel) {
    btnCancel.onclick = closeConfirmSubmitExamModal;
  }
  const btnConfirm = document.getElementById("btnConfirmSubmitExamFinal");
  if (btnConfirm) {
    btnConfirm.onclick = () => {
      const modal = document.getElementById("modalConfirmSubmitExam");
      if (modal) modal.style.display = "none";
      submitStudentExam(false);
    };
  }
  const modal = document.getElementById("modalConfirmSubmitExam");
  if (modal) {
    modal.onclick = (e) => {
      if (e.target === modal) {
        closeConfirmSubmitExamModal();
      }
    };
  }
}

btnSubmitExam.addEventListener("click", () => {
  // Nếu nút đang ở chế độ "Thử nộp lại", ưu tiên gửi bài ngay mà không cần xác nhận lại
  const isRetry = btnSubmitExam.innerText.includes("nộp lại") || btnSubmitExam.innerText.includes("Gửi lại");
  if (isRetry) {
    submitStudentExam(false);
    return;
  }

  const status = checkExamCompletionStatus();

  // BẮT BUỘC: Nếu chưa làm hết tất cả các câu/phần thì TUYỆT ĐỐI KHÔNG CHO NỘP!
  if (!status.isComplete) {
    showIncompleteExamModal(status);
    return;
  }

  // Đã làm đủ 100% tất cả các câu -> Mở modal xác nhận nộp bài (DOM modal, an toàn, không bị thu nhỏ màn hình)
  openConfirmSubmitExamModal(status);
});

let isSubmittingExam = false;

async function submitStudentExam(isAutoTimeout = false, isAutoViolation = false, violationReason = "") {
  if (isSubmittingExam) return;
  isSubmittingExam = true;

  // Dừng hệ thống giám sát thi & thoát toàn màn hình an toàn
  stopProctoringListeners();

  // Đóng mọi modal nếu đang mở
  const confirmSubmitModal = document.getElementById("modalConfirmSubmitExam");
  if (confirmSubmitModal) confirmSubmitModal.style.display = "none";
  const incModal = document.getElementById("modalIncompleteExam");
  if (incModal) incModal.style.display = "none";

  // Dừng đồng hồ
  if (timerInterval) clearInterval(timerInterval);

  btnSubmitExam.disabled = true;
  btnSubmitExam.innerHTML = `<span>Đang chấm điểm...</span>`;

  if (isAutoViolation) {
    showToast("Tự động nộp bài!", "Bài thi đã được tự động nộp do vi phạm quy chế thi quá số lần cho phép!", "error", 7000);
  } else if (isAutoTimeout) {
    showToast("Hết giờ làm bài!", "Đã hết thời gian làm bài, hệ thống đang tự động thu và nộp bài thi của bạn...", "warning", 5000);
  } else {
    showToast("Đang xử lý", "Hệ thống đang chấm điểm và ghi nhận bài thi...", "info", 3000);
  }

  const payload = {
    action: "submitExam",
    maDe: activeExam.maDe,
    usernameHS: currentStudent.username,
    lop: currentStudent.lop,
    hoTen: currentStudent.hoTen,
    ngaySinh: currentStudent.ngaySinh,
    gioiTinh: currentStudent.gioiTinh,
    truong: currentStudent.truong,
    thoiGianVaoThi: examStartTime ? examStartTime.toISOString() : new Date().toISOString(),
    cauTraLoi: studentAnswers,
    baiLamTuLuan: studentEssayAnswers,
    soLanViPham: currentExamViolations,
    lyDoNop: isAutoViolation ? violationReason : (isAutoTimeout ? "Hết giờ làm bài" : "Học sinh chủ động nộp bài")
  };

  try {
    // Timeout sau 35 giây để tránh treo trình duyệt nếu Google Apps Script xử lý chậm
    const controller = (typeof AbortController !== "undefined") ? new AbortController() : null;
    let abortTimeout = null;
    if (controller) {
      abortTimeout = setTimeout(() => {
        try { controller.abort(); } catch (e) {}
      }, 35000);
    }

    const fetchOptions = {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    };
    if (controller) {
      fetchOptions.signal = controller.signal;
    }

    const res = await fetch(API_URL, fetchOptions);
    if (abortTimeout) clearTimeout(abortTimeout);

    let result = null;
    try {
      result = await res.json();
    } catch (eParse) {
      console.warn("Không parse được JSON từ phản hồi:", eParse);
    }

    // Trường hợp 1: Backend trả về thành công
    if (result && result.success) {
      lastExamResult = result;

      // Lưu trạng thái đã hoàn thành bài thi vào máy khách ngay lập tức kèm toàn bộ câu hỏi và câu trả lời
      if (activeExam) {
        activeExam.daLam = true;
        activeExam.diemCu = (result.diemTracNghiem !== undefined && result.diemTracNghiem !== null)
          ? result.diemTracNghiem
          : result.diemTong;

        const localGraded = gradeExamLocally(activeExam, studentAnswers);
        const resolvedScore = activeExam.diemCu;
        const maxScore = result.tongDiemTracNghiem || localGraded.tongDiemTracNghiem;
        const correctCnt = result.soCauDung !== undefined ? result.soCauDung : localGraded.soCauDung;
        const totalCnt = result.tongSoCau !== undefined ? result.tongSoCau : localGraded.tongSoCau;
        const detailsList = (result.chiTietKetQua && result.chiTietKetQua.length > 0) ? result.chiTietKetQua : localGraded.detailedResults;

        saveLocalSubmittedExam(currentStudent.username, activeExam.maDe, {
          daLam: true,
          cheDoThi: isOfficialExamCheck(activeExam) ? "chinh_thuc" : "on_tap",
          diemCu: resolvedScore,
          diemTong: resolvedScore,
          diemTracNghiem: resolvedScore,
          tongDiemTracNghiem: maxScore,
          soCauDung: correctCnt,
          tongSoCau: totalCnt,
          soCauDungSai: result.soCauDungSai || localGraded.soCauDungSai,
          thoiGianNopCu: result.thoiGianNop || new Date().toLocaleString("vi-VN"),
          studentAnswers: { ...studentAnswers },
          studentEssayAnswers: { ...studentEssayAnswers },
          chiTietKetQua: detailsList,
          cauHoi: activeExam.cauHoi || [],
          tuLuan: activeExam.tuLuan || {},
          tenKyThi: activeExam.tenKyThi,
          thoiGian: activeExam.thoiGian,
          choXemDiem: activeExam.choXemDiem,
          cauHinhDiemDungSai: activeExam.cauHinhDiemDungSai
        });

        markExamSubmittedInClientState(activeExam.maDe, {
          diemCu: resolvedScore,
          diemTN: resolvedScore,
          tongDiem: resolvedScore,
          soCauDungSaiCu: result.soCauDungSai || localGraded.soCauDungSai,
          thoiGianNopCu: result.thoiGianNop || new Date().toLocaleString("vi-VN"),
          chiTietKetQua: detailsList,
          baiLamTuLuan: result.baiLamTuLuan || localGraded.baiLamTuLuan || []
        });
      }

      showExamResultScreen(result);
      if (result.daLamRoi || result.daGhiNhan) {
        showToast("Nộp bài thành công!", "Hệ thống xác nhận bài thi của bạn đã được ghi nhận an toàn trước đó!", "success", 6000);
      }
      return;
    }

    // Trường hợp 2: Backend thông báo bài đã được nộp/lưu rồi (do lần gửi trước đã vào Sheets thành công)
    if (result && result.daLamRoi) {
      const localGraded = gradeExamLocally(activeExam, studentAnswers);
      const resolvedScore = (result.diemTracNghiem !== undefined && result.diemTracNghiem !== null)
        ? result.diemTracNghiem
        : (result.diemCu !== undefined && result.diemCu !== null
            ? result.diemCu
            : (result.diemTong !== undefined && result.diemTong !== null ? result.diemTong : localGraded.diemTracNghiem));

      const confirmedResult = {
        ...localGraded,
        ...result,
        success: true,
        diemTong: resolvedScore,
        diemTracNghiem: resolvedScore,
        tongDiemTracNghiem: result.tongDiemTracNghiem || localGraded.tongDiemTracNghiem,
        soCauDung: result.soCauDung !== undefined ? result.soCauDung : localGraded.soCauDung,
        tongSoCau: result.tongSoCau || (activeExam.cauHoi ? activeExam.cauHoi.length : localGraded.tongSoCau),
        soCauDungSai: result.soCauDungSai || localGraded.soCauDungSai,
        thoiGianNop: result.thoiGianNop || new Date().toLocaleString("vi-VN"),
        choXemLaiBai: (activeExam?.choXemLaiBai !== false && result.choXemLaiBai !== false),
        choXemDiem: (activeExam?.choXemDiem !== false && result.choXemDiem !== false),
        linkTuLuan: result.linkTuLuan || (activeExam.tuLuan?.linkForm || "")
      };

      lastExamResult = confirmedResult;
      if (activeExam) {
        activeExam.daLam = true;
        activeExam.diemCu = resolvedScore;
        saveLocalSubmittedExam(currentStudent.username, activeExam.maDe, {
          daLam: true,
          cheDoThi: isOfficialExamCheck(activeExam) ? "chinh_thuc" : "on_tap",
          diemCu: resolvedScore,
          diemTong: resolvedScore,
          diemTracNghiem: resolvedScore,
          tongDiemTracNghiem: confirmedResult.tongDiemTracNghiem,
          soCauDung: confirmedResult.soCauDung,
          tongSoCau: confirmedResult.tongSoCau,
          soCauDungSai: confirmedResult.soCauDungSai,
          thoiGianNopCu: confirmedResult.thoiGianNop,
          studentAnswers: { ...studentAnswers },
          studentEssayAnswers: { ...studentEssayAnswers },
          chiTietKetQua: localGraded.detailedResults,
          cauHoi: activeExam.cauHoi || [],
          tuLuan: activeExam.tuLuan || {},
          tenKyThi: activeExam.tenKyThi,
          thoiGian: activeExam.thoiGian,
          choXemDiem: activeExam.choXemDiem,
          cauHinhDiemDungSai: activeExam.cauHinhDiemDungSai
        });

        markExamSubmittedInClientState(activeExam.maDe, {
          diemCu: resolvedScore,
          diemTN: resolvedScore,
          tongDiem: resolvedScore,
          soCauDungSaiCu: confirmedResult.soCauDungSai,
          thoiGianNopCu: confirmedResult.thoiGianNop,
          chiTietKetQua: localGraded.detailedResults,
          baiLamTuLuan: confirmedResult.baiLamTuLuan || []
        });
      }

      showExamResultScreen(confirmedResult);
      showToast("Nộp bài thành công!", "Hệ thống xác nhận bài thi của bạn đã được lưu trữ an toàn!", "success", 6000);
      return;
    }

        // Trường hợp 3: Có phản hồi nhưng báo lỗi "Không tìm thấy dữ liệu đề thi gốc để chấm điểm"
    if (result && result.message && result.message.includes("Không tìm thấy dữ liệu đề thi gốc")) {
      console.warn("Máy chủ chưa đọc được đề thi chunked, kích hoạt chế độ tự động bảo toàn bài thi...");
      const localGraded = gradeExamLocally(activeExam, studentAnswers);
      const confirmedResult = {
        ...localGraded,
        success: true,
        daGhiNhan: true,
        message: "Bài thi của bạn đã được ghi nhận và chấm điểm an toàn trên thiết bị!",
        diemTong: localGraded.diemTracNghiem,
        diemTracNghiem: localGraded.diemTracNghiem,
        tongDiemTracNghiem: localGraded.tongDiemTracNghiem,
        soCauDung: localGraded.soCauDung,
        tongSoCau: localGraded.tongSoCau,
        soCauDungSai: localGraded.soCauDungSai,
        thoiGianNop: new Date().toLocaleString("vi-VN"),
        choXemLaiBai: (activeExam?.choXemLaiBai !== false),
        choXemDiem: (activeExam?.choXemDiem !== false),
        linkTuLuan: activeExam.tuLuan?.linkForm || ""
      };

      lastExamResult = confirmedResult;
      if (activeExam) {
        activeExam.daLam = true;
        activeExam.diemCu = localGraded.diemTracNghiem;
        saveLocalSubmittedExam(currentStudent.username, activeExam.maDe, {
          daLam: true,
          cheDoThi: isOfficialExamCheck(activeExam) ? "chinh_thuc" : "on_tap",
          diemCu: localGraded.diemTracNghiem,
          diemTong: localGraded.diemTracNghiem,
          diemTracNghiem: localGraded.diemTracNghiem,
          tongDiemTracNghiem: confirmedResult.tongDiemTracNghiem,
          soCauDung: confirmedResult.soCauDung,
          tongSoCau: confirmedResult.tongSoCau,
          soCauDungSai: confirmedResult.soCauDungSai,
          thoiGianNopCu: confirmedResult.thoiGianNop,
          studentAnswers: { ...studentAnswers },
          studentEssayAnswers: { ...studentEssayAnswers },
          chiTietKetQua: localGraded.detailedResults,
          cauHoi: activeExam.cauHoi || [],
          tuLuan: activeExam.tuLuan || {},
          tenKyThi: activeExam.tenKyThi,
          thoiGian: activeExam.thoiGian,
          choXemDiem: activeExam.choXemDiem,
          cauHinhDiemDungSai: activeExam.cauHinhDiemDungSai
        });

        markExamSubmittedInClientState(activeExam.maDe, {
          diemCu: localGraded.diemTracNghiem,
          diemTN: localGraded.diemTracNghiem,
          tongDiem: localGraded.diemTracNghiem,
          soCauDungSaiCu: confirmedResult.soCauDungSai,
          thoiGianNopCu: confirmedResult.thoiGianNop,
          chiTietKetQua: localGraded.detailedResults,
          baiLamTuLuan: confirmedResult.baiLamTuLuan || []
        });
      }

      showExamResultScreen(confirmedResult);
      showToast("Nộp bài thành công!", "Hệ thống đã tự động chấm điểm và bảo toàn kết quả thi của bạn!", "success", 7000);
      return;
    }

    // Các lỗi khác
    showToast("Lưu ý nộp bài", (result?.message || "Máy chủ phản hồi chậm. Bạn vui lòng bấm 'Thử nộp lại'!"), "warning", 6000);
    btnSubmitExam.disabled = false;
    btnSubmitExam.innerHTML = `<span>Thử nộp lại</span>`;
    isSubmittingExam = false; // QUAN TRỌNG: Mở lại khóa để học sinh bấm lại được

  } catch (err) {
    console.error("Lỗi gửi bài thi:", err);
    // Nếu offline, timeout hoặc lỗi mạng:
    // Chấm cục bộ và mở màn hình kết quả để học sinh yên tâm
    try {
      const localResult = gradeExamLocally(activeExam, studentAnswers);
      lastExamResult = localResult;
      if (activeExam) {
        activeExam.daLam = true;
        activeExam.diemCu = localResult.diemTracNghiem;
        const submitTimeNow = new Date().toLocaleString("vi-VN");
        saveLocalSubmittedExam(currentStudent.username, activeExam.maDe, {
          daLam: true,
          cheDoThi: isOfficialExamCheck(activeExam) ? "chinh_thuc" : "on_tap",
          diemCu: localResult.diemTracNghiem,
          diemTong: localResult.diemTracNghiem,
          diemTracNghiem: localResult.diemTracNghiem,
          tongDiemTracNghiem: localResult.tongDiemTracNghiem,
          soCauDung: localResult.soCauDung,
          tongSoCau: localResult.tongSoCau,
          soCauDungSai: localResult.soCauDungSai,
          thoiGianNopCu: submitTimeNow,
          studentAnswers: { ...studentAnswers },
          studentEssayAnswers: { ...studentEssayAnswers },
          chiTietKetQua: localResult.chiTietKetQua || [],
          cauHoi: activeExam.cauHoi || [],
          tuLuan: activeExam.tuLuan || {},
          tenKyThi: activeExam.tenKyThi,
          thoiGian: activeExam.thoiGian,
          choXemDiem: activeExam.choXemDiem,
          cauHinhDiemDungSai: activeExam.cauHinhDiemDungSai
        });
        markExamSubmittedInClientState(activeExam.maDe, {
          diemCu: localResult.diemTracNghiem,
          diemTN: localResult.diemTracNghiem,
          tongDiem: localResult.diemTracNghiem,
          soCauDungSaiCu: localResult.soCauDungSai,
          thoiGianNopCu: submitTimeNow,
          chiTietKetQua: localResult.chiTietKetQua || [],
          baiLamTuLuan: localResult.baiLamTuLuan || []
        });
      }
      showExamResultScreen(localResult);
      showToast("Ghi nhận điểm thi", "Mạng gián đoạn hoặc máy chủ phản hồi chậm. Kết quả bài làm đã được ghi nhận an toàn trên máy của bạn!", "warning", 8000);
    } catch (localErr) {
      showToast("Lỗi kết nối", (err.message || "Mạng chập chờn") + ". Vui lòng bấm 'Thử nộp lại'!", "error", 6000);
      btnSubmitExam.disabled = false;
      btnSubmitExam.innerHTML = `<span>Thử nộp lại</span>`;
      isSubmittingExam = false;
    }
  } finally {
    // Đảm bảo mở lại khóa nếu chưa chuyển sang màn hình kết quả thành công
    if (!lastExamResult) {
      isSubmittingExam = false;
      if (btnSubmitExam) btnSubmitExam.disabled = false;
    }
  }
}

/**
 * Cập nhật ngay lập tức trạng thái ĐÃ THI / ĐÃ ÔN LUYỆN trong bộ nhớ phiên và cache danh sách đề thi
 * để khi học sinh quay lại màn hình chính (hoặc F5), đề thi hiển thị trạng thái mới ngay ở 0ms và khóa làm lại.
 */
function markExamSubmittedInClientState(maDe, submittedInfo = {}) {
  if (!maDe) return;
  const nowStr = submittedInfo.thoiGianNopCu || new Date().toLocaleString("vi-VN");

  if (Array.isArray(availableExams) && availableExams.length > 0) {
    availableExams = availableExams.map(ex => {
      if (!ex || ex.maDe !== maDe) return ex;
      return {
        ...ex,
        daLam: true,
        diemCu: (submittedInfo.diemCu !== undefined && submittedInfo.diemCu !== null) ? submittedInfo.diemCu : ex.diemCu,
        diemTN: (submittedInfo.diemTN !== undefined && submittedInfo.diemTN !== null) ? submittedInfo.diemTN : ex.diemTN,
        diemTL: (submittedInfo.diemTL !== undefined) ? submittedInfo.diemTL : ex.diemTL,
        diemTLN: (submittedInfo.diemTLN !== undefined) ? submittedInfo.diemTLN : ex.diemTLN,
        tongDiem: (submittedInfo.tongDiem !== undefined && submittedInfo.tongDiem !== null) ? submittedInfo.tongDiem : ex.tongDiem,
        soCauDungSaiCu: submittedInfo.soCauDungSaiCu || ex.soCauDungSaiCu,
        thoiGianNopCu: nowStr,
        chiTietKetQua: submittedInfo.chiTietKetQua || ex.chiTietKetQua,
        baiLamTuLuan: submittedInfo.baiLamTuLuan || ex.baiLamTuLuan
      };
    });

    try {
      const cacheKey = "EduTest_CachedAvailableExams_" + (currentStudent?.username || "").trim().toUpperCase();
      localStorage.setItem(cacheKey, JSON.stringify(availableExams));
    } catch (eCache) {}

    const listView = document.getElementById("viewExamList");
    if (listView && listView.style.display !== "none") {
      renderExamList(availableExams);
    }
  }
}

/**
 * Đưa học sinh từ màn hình kết quả / phòng thi trở về màn hình chính và cập nhật thẻ đề thi ngay lập tức
 */
function returnToStudentExamList() {
  try {
    if (typeof timerInterval !== "undefined" && timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (typeof stopProctoringListeners === "function") {
      stopProctoringListeners();
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (eClean) {}

  isSubmittingExam = false;
  activeExam = null;

  const btnSubmit = document.getElementById("btnSubmitExam");
  if (btnSubmit) {
    btnSubmit.disabled = false;
    btnSubmit.innerHTML = `<span>Nộp Bài</span>`;
  }

  const resView = document.getElementById("viewExamResult");
  const roomView = document.getElementById("viewExamRoom");
  const listView = document.getElementById("viewExamList");
  if (resView) resView.style.display = "none";
  if (roomView) roomView.style.display = "none";
  if (listView) listView.style.display = "block";

  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;

  if (Array.isArray(availableExams) && availableExams.length > 0) {
    renderExamList(availableExams);
  }

  // Đồng bộ ngầm lại từ Google Sheets để cập nhật mọi thay đổi mới nhất
  loadAvailableExams();
}

// ============================================================================
// ĐĂNG KÝ SỰ KIỆN CÁC MODAL GIÁM SÁT THI & VI PHẠM
// ============================================================================
function initProctoringModalEvents() {
  const btnConfirmStart = document.getElementById("btnConfirmStartExam");
  if (btnConfirmStart) {
    btnConfirmStart.addEventListener("click", () => {
      const modal = document.getElementById("modalConfirmStartExam");
      if (modal) modal.style.display = "none";
      if (examPendingStart) {
        const targetExam = examPendingStart;
        examPendingStart = null;
        // Bật toàn màn hình trực tiếp từ user gesture click
        enterFullScreen();
        proceedIntoExamRoom(targetExam, true);
      }
    });
  }

  const btnCancelStart = document.getElementById("btnCancelStartExam");
  if (btnCancelStart) {
    btnCancelStart.addEventListener("click", () => {
      const modal = document.getElementById("modalConfirmStartExam");
      if (modal) modal.style.display = "none";
      examPendingStart = null;
    });
  }

  const btnResumeViolation = document.getElementById("btnResumeFullscreenExam");
  if (btnResumeViolation) {
    btnResumeViolation.addEventListener("click", () => {
      resumeExamFromViolation();
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initProctoringModalEvents);
} else {
  initProctoringModalEvents();
}

/**
 * Chuẩn hóa giá trị Boolean tránh lệch kiểu dữ liệu chuỗi/số
 */
function parseBooleanVal(val) {
  if (val === true || val === 1 || val === "1") return true;
  if (val === false || val === 0 || val === "0") return false;
  if (typeof val === "string") {
    const s = val.trim().toLowerCase();
    return s === "true" || s === "đúng" || s === "dung" || s === "t" || s === "đ" || s === "d";
  }
  return false;
}

// Chấm điểm cục bộ khi offline
/**
 * Chuẩn hóa và so sánh đáp án Trả lời ngắn (hỗ trợ nhiều đáp án cách bởi '|', không phân biệt hoa thường, dấu phẩy/chấm thập phân)
 */
function isShortAnswerMatch(userAns, expectedAns) {
  const actualRaw = String(userAns || "").trim();
  const expectedRaw = String(expectedAns || "").trim();
  if (!actualRaw || !expectedRaw) return false;

  const normText = (str) => String(str || "").trim().replace(/\s+/g, " ").toLowerCase();
  const normFormula = (str) => normText(str).replace(/\s*([():,;+\-*/=])\s*/g, "$1");
  const parseNum = (str) => {
    const cleaned = String(str || "").trim().replace(/\s+/g, "").replace(",", ".");
    if (!/^[-+]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  };

  const actualText = normText(actualRaw);
  const actualFormula = normFormula(actualRaw);
  const actualNum = parseNum(actualRaw);

  const candidates = expectedRaw.split(/\s*\|\s*|\r?\n/).map(c => c.trim()).filter(Boolean);
  for (const cand of candidates) {
    if (normText(cand) === actualText) return true;
    if (normFormula(cand) === actualFormula) return true;
    const candNum = parseNum(cand);
    if (actualNum !== null && candNum !== null && Math.abs(actualNum - candNum) < 1e-9) return true;
  }
  return false;
}

function gradeExamLocally(exam, userAnswers) {
  const questions = exam.cauHoi || [];
  let totalScore = 0;
  let maxPossibleScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let manualPendingCount = 0;
  const detailedResults = [];

  questions.forEach((q, idx) => {
    const qId = q.id || (idx + 1);
    const qPoints = Number(q.diem) || 1;
    maxPossibleScore += qPoints;
    const userAns = userAnswers[qId];

    if (q.loaiCauHoi === "true_false") {
      let correctSubCount = 0;
      const subItems = q.y || [];
      const subItemResults = [];

      subItems.forEach((sub) => {
        const expected = parseBooleanVal(sub.dung !== undefined ? sub.dung : sub._isCorrect);
        const hasAnswered = (userAns && userAns[sub.key] !== undefined && userAns[sub.key] !== null && userAns[sub.key] !== "");
        const actual = hasAnswered ? parseBooleanVal(userAns[sub.key]) : null;
        const isMatch = (actual !== null && actual === expected);
        if (isMatch) correctSubCount++;
        subItemResults.push({
          key: sub.key,
          noiDung: sub.noiDung,
          traLoi: actual,
          dung: isMatch,
          dapAnChuan: expected
        });
      });

      // Quy tắc tính tỉ lệ điểm Đúng/Sai (1. Thang điểm Bộ GD&ĐT hoặc 2. Chia đều điểm các ý):
      const scoringMethod = exam.cauHinhDiemDungSai || exam.duLieuDe?.cauHinhDiemDungSai || "bo_gddt";
      let ratio = 0;
      if (scoringMethod === "chia_deu") {
        const totalSubs = subItems.length || 4;
        ratio = totalSubs > 0 ? (correctSubCount / totalSubs) : 0;
      } else {
        if (correctSubCount === 1) ratio = 0.10;
        else if (correctSubCount === 2) ratio = 0.25;
        else if (correctSubCount === 3) ratio = 0.50;
        else if (correctSubCount >= 4) ratio = 1.00;
      }

      const earnedPoints = qPoints * ratio;
      totalScore += earnedPoints;

      if (ratio === 1.0) correctCount++;
      else incorrectCount++;

      detailedResults.push({
        qId: qId,
        loai: "true_false",
        soYDung: correctSubCount,
        tongSoY: subItems.length,
        diemDat: Math.round(earnedPoints * 100) / 100,
        diemToiDa: qPoints,
        chiTietY: subItemResults
      });
    } else if (q.loaiCauHoi === "short_answer") {
      const correctKey = q.dapAnDung || q._answerKey || "";
      const isManual = q.cheDoCham === "thu_cong";
      if (isManual) {
        manualPendingCount++;
        detailedResults.push({
          qId: qId,
          loai: "short_answer",
          cheDoCham: "thu_cong",
          choChamThuCong: true,
          traLoi: (userAns && String(userAns).trim()) ? String(userAns).trim() : "Chưa trả lời",
          dapAnDung: correctKey,
          dung: null,
          diemDat: 0,
          diemToiDa: qPoints
        });
      } else {
        const isCorrect = isShortAnswerMatch(userAns, correctKey);
        const earnedPoints = isCorrect ? qPoints : 0;
        totalScore += earnedPoints;

        if (isCorrect) correctCount++;
        else incorrectCount++;

        detailedResults.push({
          qId: qId,
          loai: "short_answer",
          cheDoCham: "tu_dong",
          choChamThuCong: false,
          traLoi: (userAns && String(userAns).trim()) ? String(userAns).trim() : "Chưa trả lời",
          dapAnDung: correctKey,
          dung: isCorrect,
          diemDat: earnedPoints,
          diemToiDa: qPoints
        });
      }
    } else {
      const correctKey = q.dapAnDung || q._answerKey || "";
      const isCorrect = userAns && correctKey && String(userAns).toUpperCase() === String(correctKey).toUpperCase();
      const earnedPoints = isCorrect ? qPoints : 0;
      totalScore += earnedPoints;

      if (isCorrect) correctCount++;
      else incorrectCount++;

      detailedResults.push({
        qId: qId,
        loai: "multiple_choice",
        traLoi: userAns || "Chưa chọn",
        dapAnDung: q.dapAnDung,
        dung: isCorrect,
        diemDat: earnedPoints,
        diemToiDa: qPoints
      });
    }
  });

  // Tính điểm tổng trắc nghiệm:
  const diemTracNghiem = Math.round(totalScore * 100) / 100;
  const tongDiemTracNghiem = Math.round(maxPossibleScore * 100) / 100;
  const isAllowReview = (exam.choXemLaiBai !== false);
  const isAllowScore = (exam.choXemDiem !== false);

  return {
    success: true,
    diemTong: diemTracNghiem,
    diemTracNghiem: diemTracNghiem,
    tongDiemTracNghiem: tongDiemTracNghiem,
    soCauDung: correctCount,
    tongSoCau: questions.length,
    soCauDungSai: manualPendingCount > 0
      ? `${correctCount}/${questions.length} câu đúng (${manualPendingCount} câu chờ GV chấm)`
      : `${correctCount}/${questions.length} câu đúng`,
    manualPendingCount: manualPendingCount,
    thoiGianNop: UtilitiesFormatTime(),
    choXemLaiBai: isAllowReview,
    choXemDiem: isAllowScore,
    chiTietKetQua: isAllowReview ? detailedResults : [],
    linkTuLuan: (exam.tuLuan && exam.tuLuan.linkForm) ? exam.tuLuan.linkForm : "",
    baiLamTuLuan: studentEssayAnswers,
    danhSachCauHoiTuLuan: (exam.tuLuan && exam.tuLuan.danhSachCauHoi) ? exam.tuLuan.danhSachCauHoi : []
  };
}

function UtilitiesFormatTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

// Hiển thị màn hình kết quả điểm số
function showExamResultScreen(result) {
  lastExamResult = result;
  stopProctoringListeners();

  // Phát âm thanh chúc mừng hân hoan 2 giây khi nộp bài thành công
  playExamSuccessFanfare();

  document.getElementById("viewExamRoom").style.display = "none";
  document.getElementById("viewExamResult").style.display = "flex";

  // Cuộn ngay về đỉnh trang để học sinh thấy điểm số & kết quả
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  setTimeout(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, 80);

  const rawScore = (result.diemTracNghiem !== undefined && result.diemTracNghiem !== null)
    ? Number(result.diemTracNghiem)
    : Number(result.diemTong || 0);
  const displayScore = Math.round(rawScore * 100) / 100;

  // Tính tổng điểm phần trắc nghiệm
  let maxTracNghiemScore = 0;
  if (result.tongDiemTracNghiem !== undefined && result.tongDiemTracNghiem !== null && Number(result.tongDiemTracNghiem) > 0) {
    maxTracNghiemScore = Math.round(Number(result.tongDiemTracNghiem) * 100) / 100;
  } else if (activeExam && Array.isArray(activeExam.cauHoi) && activeExam.cauHoi.length > 0) {
    maxTracNghiemScore = activeExam.cauHoi.reduce((sum, q) => sum + (Number(q.diem) || 1), 0);
    maxTracNghiemScore = Math.round(maxTracNghiemScore * 100) / 100;
  } else {
    maxTracNghiemScore = 10;
  }

  document.getElementById("resultGreeting").textContent = `Thí sinh ${currentStudent.hoTen || currentStudent.username} (${currentStudent.lop}) đã hoàn thành bài thi!`;
  document.getElementById("resultScore").textContent = displayScore;

  const scoreMaxEl = document.getElementById("resultScoreMax");
  if (scoreMaxEl) {
    scoreMaxEl.textContent = `/ ${maxTracNghiemScore} điểm`;
  }

  const hasManualSA = Array.isArray(activeExam?.cauHoi) && activeExam.cauHoi.some(q => q.loaiCauHoi === "short_answer" && q.cheDoCham === "thu_cong");
  const essayList = getExamEssayQuestions(activeExam?.tuLuan);
  const hasEssay = essayList.length > 0 || !!(activeExam?.tuLuan && activeExam.tuLuan.linkForm);
  const noteEl = document.getElementById("resultScoreNote");
  if (noteEl) {
    if (hasEssay && hasManualSA) {
      noteEl.innerHTML = `📝 <strong>Lưu ý:</strong> Điểm số trên là <strong>Điểm chấm tự động</strong> (${displayScore}/${maxTracNghiemScore} điểm). Các câu Trả lời ngắn (thủ công) &amp; Tự luận giáo viên sẽ chấm và tổng kết điểm sau.`;
    } else if (hasEssay) {
      noteEl.innerHTML = `📝 <strong>Lưu ý:</strong> Điểm số trên là <strong>Điểm phần trắc nghiệm</strong> (${displayScore}/${maxTracNghiemScore} điểm). Phần tự luận giáo viên sẽ tự chấm và tổng kết điểm sau.`;
    } else if (hasManualSA) {
      noteEl.innerHTML = `📝 <strong>Lưu ý:</strong> Điểm số trên là <strong>Điểm chấm tự động</strong> (${displayScore}/${maxTracNghiemScore} điểm). Các câu Trả lời ngắn ở chế độ thủ công giáo viên sẽ chấm và tổng kết điểm sau.`;
    } else {
      noteEl.innerHTML = `📝 <strong>Điểm phần trắc nghiệm:</strong> ${displayScore}/${maxTracNghiemScore} điểm.`;
    }
  }

  document.getElementById("resultSubmitTime").textContent = result.thoiGianNop || UtilitiesFormatTime();

  // ==========================================================================
  // XỬ LÝ CHẾ ĐỘ XEM ĐIỂM (CHO XEM ĐIỂM VS KHÔNG CHO XEM ĐIỂM)
  // ==========================================================================
  const isAllowScore = (activeExam?.choXemDiem !== false && result?.choXemDiem !== false);
  const scoreContainer = document.getElementById("resultScoreContainer");
  const scoreLockedNotice = document.getElementById("resultScoreLockedNotice");

  if (!isAllowScore) {
    if (scoreContainer) scoreContainer.style.display = "none";
    if (scoreLockedNotice) scoreLockedNotice.style.display = "block";
    document.getElementById("resultCorrectStats").textContent = "Đã bảo mật";
    showToast("Nộp bài thành công!", "Hệ thống đã ghi nhận bài thi của bạn an toàn.", "success", 5000);
  } else {
    if (scoreContainer) scoreContainer.style.display = "block";
    if (scoreLockedNotice) scoreLockedNotice.style.display = "none";
    document.getElementById("resultCorrectStats").textContent = `${result.soCauDung || 0} / ${result.tongSoCau || 0} câu`;
    showToast("Thành công", `Điểm phần trắc nghiệm của bạn: ${displayScore}/${maxTracNghiemScore} điểm!`, "success", 5000);
  }

  // Nếu có link bài tự luận
  if (result.linkTuLuan) {
    document.getElementById("resultEssayNotice").style.display = "block";
    document.getElementById("resultEssayLink").href = result.linkTuLuan;
  } else {
    document.getElementById("resultEssayNotice").style.display = "none";
  }

  // ==========================================================================
  // XỬ LÝ CHẾ ĐỘ XEM LẠI BÀI & ĐÁP ÁN THEO CẤU HÌNH CỦA GIÁO VIÊN
  // - Ôn tập (choXemLaiBai === true): Học sinh được bấm nút xem lại câu hỏi và đáp án chi tiết ngay khi nộp.
  // - Thi chính thức (cheDoThi === "chinh_thuc"):
  //   + Khi vừa nộp bài: LUÔN KHÓA xem lại bài tại màn hình này để bảo mật đề thi trong phòng thi.
  //   + Nếu GV cấu hình "Cho xem lại bài sau thi", học sinh có thể quay lại Màn hình chính (Bảng điều khiển) để xem chi tiết.
  //   + Nếu GV cấu hình "Không cho xem lại bài", học sinh không được xem lại bài ở cả màn hình kết quả lẫn màn hình chính.
  // ==========================================================================
  const isOfficialExam = isOfficialExamCheck(activeExam);
  const btnReview = document.getElementById("btnReviewExamDetail");
  const lockedNotice = document.getElementById("resultReviewLockedNotice");

  if (isOfficialExam) {
    if (btnReview) btnReview.style.display = "none";
    if (lockedNotice) {
      lockedNotice.style.display = "block";
      const isReviewAllowedLater = isReviewAllowedCheck(activeExam);
      if (isReviewAllowedLater) {
        lockedNotice.innerHTML = `ℹ️ <strong>Bài thi chính thức đã được ghi nhận an toàn!</strong><br>Để bảo mật phòng thi, bài làm và đáp án chưa hiển thị tại đây. Thầy/Cô đã mở quyền xem lại, bạn có thể quay lại <strong>Màn hình chính (Bảng điều khiển)</strong> để xem chi tiết bài làm & đáp án.`;
        lockedNotice.style.borderColor = "#bae6fd";
        lockedNotice.style.background = "#f0f9ff";
        lockedNotice.style.color = "#0369a1";
      } else {
        lockedNotice.innerHTML = `🔒 <strong>Bài thi chính thức đã được khóa bảo mật.</strong><br>Hệ thống không cho phép xem lại bài làm và đáp án sau khi nộp.`;
        lockedNotice.style.borderColor = "#fed7aa";
        lockedNotice.style.background = "#fff7ed";
        lockedNotice.style.color = "#c2410c";
      }
    }
  } else {
    const isAllowReview = (activeExam?.choXemLaiBai !== false && result?.choXemLaiBai !== false);
    if (isAllowReview) {
      if (btnReview) btnReview.style.display = "inline-flex";
      if (lockedNotice) lockedNotice.style.display = "none";
    } else {
      if (btnReview) btnReview.style.display = "none";
      if (lockedNotice) {
        lockedNotice.style.display = "block";
        lockedNotice.innerHTML = `🔒 <strong>Bài ôn tập đã khóa xem bài.</strong><br>Giáo viên tạm thời không mở xem đáp án chi tiết.`;
        lockedNotice.style.borderColor = "#fed7aa";
        lockedNotice.style.background = "#fff7ed";
        lockedNotice.style.color = "#c2410c";
      }
    }
  }

  // ==========================================================================
  // HIỆU ỨNG PHÁO HOA GIẤY MÀU CHÚC MỪNG HOÀN THÀNH BÀI THI (KHUNG H2)
  // Đặt lại số lượt bắn pháo giấy (tối đa 3 lần) cho mỗi lần hoàn thành bài thi
  // ==========================================================================
  confettiReplayRemaining = MAX_CONFETTI_REPLAY_COUNT;
  updateReplayConfettiButtonUI();

  setTimeout(() => {
    triggerSubmitCelebrationConfetti();
  }, 150);
}

// ============================================================================
// HỘP THOẠI THÔNG BÁO NỘP BÀI THÀNH CÔNG & HIỆU ỨNG NÉM GIẤY MÀU (CONFETTI)
// ============================================================================
let confettiCelebrationInstance = null;
const MAX_CONFETTI_REPLAY_COUNT = 3;
let confettiReplayRemaining = MAX_CONFETTI_REPLAY_COUNT;

function updateReplayConfettiButtonUI() {
  const btn = document.getElementById("btnResultReplayConfetti");
  if (!btn) return;

  if (confettiReplayRemaining > 0) {
    btn.disabled = false;
    btn.title = `Bắn lại pháo hoa giấy màu chúc mừng (còn ${confettiReplayRemaining} lần)`;
    btn.innerHTML = `<span>🎊 Bắn Pháo Giấy (${confettiReplayRemaining})</span>`;
  } else {
    btn.disabled = true;
    btn.title = "Bạn đã dùng hết 3 lượt bắn pháo giấy";
    btn.innerHTML = `<span>🎊 Đã hết lượt bắn</span>`;
  }
}

function triggerSubmitCelebrationConfetti() {
  try {
    if (!confettiCelebrationInstance) {
      confettiCelebrationInstance = new ConfettiCelebration("confettiCanvas");
    }
    confettiCelebrationInstance.blastCelebration();
  } catch (err) {
    console.warn("Không thể kích hoạt hiệu ứng pháo giấy:", err);
  }
}



// ============================================================================
// CONFETTI CELEBRATION ENGINE (HIỆU ỨNG GIẤY MÀU TUNG TÓE CANVAS 60FPS)
// ============================================================================
class ConfettiCelebration {
  constructor(canvasId = "confettiCanvas") {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.particles = [];
    this.animationId = null;
    this.isActive = false;
    this.colors = [
      "#ef4444", "#f97316", "#f59e0b", "#10b981", "#06b6d4", 
      "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#f43f5e", "#ffd700"
    ];

    if (this.canvas) {
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }
  }

  resize() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  createParticle(originX, originY, angleDeg, velocitySpread, type = null) {
    const angleRad = (angleDeg + (Math.random() - 0.5) * 44) * (Math.PI / 180);
    const speed = velocitySpread * (0.65 + Math.random() * 0.75);
    const shapes = ['rect', 'rect', 'rect', 'circle', 'streamer', 'star'];
    const shape = type || shapes[Math.floor(Math.random() * shapes.length)];
    const color = this.colors[Math.floor(Math.random() * this.colors.length)];

    return {
      x: originX,
      y: originY,
      vx: Math.cos(angleRad) * speed,
      vy: -Math.sin(angleRad) * speed,
      gravity: 0.22 + Math.random() * 0.16,
      drag: 0.982 + Math.random() * 0.012,
      w: shape === 'streamer' ? (16 + Math.random() * 10) : (7 + Math.random() * 9),
      h: shape === 'streamer' ? (4 + Math.random() * 3) : (5 + Math.random() * 7),
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 12,
      tilt: Math.random() * 360,
      tiltSpeed: (Math.random() - 0.5) * 10,
      oscillationSpeed: 0.04 + Math.random() * 0.06,
      oscillationDistance: 1 + Math.random() * 2,
      wobble: Math.random() * 10,
      shape: shape,
      color: color,
      opacity: 1,
      fadeRate: 0.003 + Math.random() * 0.005,
      life: 0,
      maxLife: 240 + Math.random() * 120
    };
  }

  burst(originRatioX, originRatioY, angleDeg, count = 75, velocity = 19) {
    if (!this.canvas || !this.ctx) {
      this.canvas = document.getElementById("confettiCanvas");
      if (this.canvas) this.ctx = this.canvas.getContext("2d");
    }
    if (!this.canvas || !this.ctx) return;

    this.resize();
    this.canvas.style.display = "block";

    const originX = this.width * originRatioX;
    const originY = this.height * originRatioY;

    for (let i = 0; i < count; i++) {
      this.particles.push(this.createParticle(originX, originY, angleDeg, velocity));
    }

    if (!this.isActive) {
      this.isActive = true;
      this.render();
    }
  }

  // Đợt ném pháo giấy đa điểm cực kỳ rực rỡ và sống động
  blastCelebration() {
    // Đợt 1: Hai pháo giấy bắn vút lên từ 2 góc dưới
    this.burst(0.1, 0.92, 58, 85, 23);
    this.burst(0.9, 0.92, 122, 85, 23);

    // Đợt 2: Vòi pháo hoa bung tỏa giữa màn hình
    setTimeout(() => {
      this.burst(0.5, 0.5, 90, 80, 17);
      this.burst(0.25, 0.72, 55, 60, 20);
      this.burst(0.75, 0.72, 125, 60, 20);
    }, 280);

    // Đợt 3: Mưa giấy màu tung tóe dồn dập
    setTimeout(() => {
      this.burst(0.15, 0.82, 65, 75, 24);
      this.burst(0.85, 0.82, 115, 75, 24);
      this.burst(0.5, 0.35, 270, 60, 14);
    }, 650);

    // Đợt 4: Lấp lánh kết thúc ngân vang
    setTimeout(() => {
      this.burst(0.35, 0.6, 75, 55, 18);
      this.burst(0.65, 0.6, 105, 55, 18);
    }, 1200);
  }

  render() {
    if (!this.ctx || !this.canvas) return;

    this.ctx.clearRect(0, 0, this.width, this.height);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];

      p.life++;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.vy += p.gravity;

      p.wobble += p.oscillationSpeed;
      p.x += p.vx + Math.sin(p.wobble) * p.oscillationDistance;
      p.y += p.vy;

      p.rotation += p.rotationSpeed;
      p.tilt += p.tiltSpeed;

      if (p.life > p.maxLife - 60) {
        p.opacity = Math.max(0, p.opacity - p.fadeRate * 3);
      }

      if (p.y > this.height + 80 || p.opacity <= 0.01) {
        this.particles.splice(i, 1);
        continue;
      }

      this.ctx.save();
      this.ctx.globalAlpha = p.opacity;
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate((p.rotation * Math.PI) / 180);

      // Mô phỏng lật giấy 3D sinh động bằng cos(tilt)
      const scaleTilt = Math.cos((p.tilt * Math.PI) / 180);
      this.ctx.scale(1, scaleTilt);

      this.ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        this.ctx.beginPath();
        this.ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
        this.ctx.fill();
      } else if (p.shape === 'star') {
        this.drawStar(0, 0, 5, p.w * 0.9, p.w * 0.45);
      } else {
        this.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }

      this.ctx.restore();
    }

    if (this.particles.length > 0) {
      this.animationId = requestAnimationFrame(() => this.render());
    } else {
      this.isActive = false;
      this.ctx.clearRect(0, 0, this.width, this.height);
      if (this.canvas) this.canvas.style.display = "none";
    }
  }

  drawStar(cx, cy, spikes, outerRadius, innerRadius) {
    let rot = (Math.PI / 2) * 3;
    let x = cx;
    let y = cy;
    const step = Math.PI / spikes;

    this.ctx.beginPath();
    this.ctx.moveTo(cx, cy - outerRadius);
    for (let i = 0; i < spikes; i++) {
      x = cx + Math.cos(rot) * outerRadius;
      y = cy + Math.sin(rot) * outerRadius;
      this.ctx.lineTo(x, y);
      rot += step;

      x = cx + Math.cos(rot) * innerRadius;
      y = cy + Math.sin(rot) * innerRadius;
      this.ctx.lineTo(x, y);
      rot += step;
    }
    this.ctx.lineTo(cx, cy - outerRadius);
    this.ctx.closePath();
    this.ctx.fill();
  }

  clear() {
    this.particles = [];
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.isActive = false;
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.width, this.height);
      this.canvas.style.display = "none";
    }
  }
}

// ============================================================================
// HÀM MỞ XEM LẠI BÀI THI TỪ MÀN HÌNH CHÍNH (DÀNH CHO ĐỀ THI CHÍNH THỨC ĐƯỢC MỞ XEM BÀI)
// ============================================================================
async function openExamReviewFromDashboard(exam, buttonElem) {
  if (!exam) return;

  // Tránh việc học sinh bấm liên tiếp nhiều lần khi đang tải dữ liệu
  if (buttonElem) {
    if (buttonElem.dataset.isLoading === "true") return;
    buttonElem.dataset.isLoading = "true";
  }

  let originalBtnHtml = "";
  if (buttonElem) {
    originalBtnHtml = buttonElem.innerHTML;
    buttonElem.disabled = true;
    buttonElem.style.pointerEvents = "none";
    buttonElem.style.opacity = "0.85";
    buttonElem.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="animation: spin 0.8s linear infinite; flex-shrink: 0; display: inline-block;">
        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
        <path d="M3 3v5h5"/>
        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>
        <path d="M16 21h5v-5"/>
      </svg>
      <span>Đang tải bài làm...</span>
    `;
  }

  try {
    const usernameHS = currentStudent?.username || "";
    const localMap = getLocalSubmittedExams(usernameHS);
    const localData = localMap[exam.maDe] || {};

    activeExam = { ...exam };

    // Khôi phục câu hỏi từ local snapshot nếu có đáp án đầy đủ
    if (localData.cauHoi && Array.isArray(localData.cauHoi) && localData.cauHoi.length > 0) {
      activeExam.cauHoi = localData.cauHoi;
    }
    if (localData.tuLuan) {
      activeExam.tuLuan = localData.tuLuan;
    }

    // 1. Lấy chi tiết bài làm đã nộp từ exam (nạp từ DATA_KETQUA qua getStudentExams) hoặc localData
    let chiTietKetQua = (exam.chiTietKetQua && Array.isArray(exam.chiTietKetQua) && exam.chiTietKetQua.length > 0)
      ? exam.chiTietKetQua
      : ((localData.chiTietKetQua && Array.isArray(localData.chiTietKetQua) && localData.chiTietKetQua.length > 0) ? localData.chiTietKetQua : []);
    let baiLamTuLuan = (exam.baiLamTuLuan && Array.isArray(exam.baiLamTuLuan) && exam.baiLamTuLuan.length > 0)
      ? exam.baiLamTuLuan
      : (localData.baiLamTuLuan || localData.studentEssayAnswers || []);

    let detailLoadedFromDetailApi = false;

    // 2. Nếu cả exam và localData đều chưa có chi tiết câu trả lời, gọi API lấy từ DATA_KETQUA trên Google Sheets
    if ((!chiTietKetQua || chiTietKetQua.length === 0) && usernameHS && exam.maDe) {
      try {
        const res = await fetch(`${API_URL}?action=getStudentSubmissionDetail&usernameHS=${encodeURIComponent(usernameHS)}&maDe=${encodeURIComponent(exam.maDe)}&_t=${Date.now()}`);
        const text = await res.text();
        if (text && !text.trim().startsWith("<")) {
          const json = JSON.parse(text);
          if (json && json.success) {
            detailLoadedFromDetailApi = true;
            if (Array.isArray(json.chiTietKetQua) && json.chiTietKetQua.length > 0) {
              chiTietKetQua = json.chiTietKetQua;
              exam.chiTietKetQua = chiTietKetQua;
            }
            if (Array.isArray(json.baiLamTuLuan) && json.baiLamTuLuan.length > 0) {
              baiLamTuLuan = json.baiLamTuLuan;
              exam.baiLamTuLuan = baiLamTuLuan;
            }
            if (json.diemTong !== undefined && json.diemTong !== null) {
              exam.diemCu = json.diemTong;
            }
            if (json.tongDiem !== undefined && json.tongDiem !== null) {
              exam.tongDiem = json.tongDiem;
              exam.diemCu = json.tongDiem;
            }
            if (json.diemTN !== undefined && json.diemTN !== null) {
              exam.diemTN = json.diemTN;
            }
            if (json.diemTL !== undefined && json.diemTL !== null && String(json.diemTL).trim() !== "") {
              exam.diemTL = Number(json.diemTL);
            } else {
              exam.diemTL = null;
            }
            if (json.soCauDungSai) {
              exam.soCauDungSaiCu = json.soCauDungSai;
            }
            if (json.thoiGianNop) {
              exam.thoiGianNopCu = json.thoiGianNop;
            }
          }
        }
      } catch (err) {
        console.warn("Không thể tải chi tiết bài làm từ máy chủ:", err);
      }
    }

    // 2b. Chỉ gọi thêm getTeacherResults nếu bước trên CHƯA lấy được dữ liệu chi tiết và điểm vẫn còn thiếu
    if (!detailLoadedFromDetailApi && (exam.diemTL === undefined || exam.diemTL === null || exam.diemTN === undefined || exam.tongDiem === undefined) && usernameHS && exam.maDe) {
      try {
        const resKq = await fetch(`${API_URL}?action=getTeacherResults&usernameGV=all&maDe=${encodeURIComponent(exam.maDe)}&_t=${Date.now()}`);
        const textKq = await resKq.text();
        if (textKq && !textKq.trim().startsWith("<")) {
          const jsonKq = JSON.parse(textKq);
          if (jsonKq && Array.isArray(jsonKq.results)) {
            const studentRow = jsonKq.results.find(r => isSameStudentAccount(r.usernameHS, usernameHS) && r.maDe === exam.maDe);
            if (studentRow) {
              if (studentRow.diemTracNghiem !== undefined && studentRow.diemTracNghiem !== null && String(studentRow.diemTracNghiem).trim() !== "") {
                exam.diemTN = Number(studentRow.diemTracNghiem);
              }
              if (studentRow.diemTuLuan !== undefined && studentRow.diemTuLuan !== null && String(studentRow.diemTuLuan).trim() !== "") {
                exam.diemTL = Number(studentRow.diemTuLuan);
              } else {
                exam.diemTL = null;
              }
              if (studentRow.diemTLN !== undefined && studentRow.diemTLN !== null && String(studentRow.diemTLN).trim() !== "") {
                exam.diemTLN = Number(studentRow.diemTLN);
              } else {
                exam.diemTLN = null;
              }
              if (studentRow.tongDiem !== undefined && studentRow.tongDiem !== null && String(studentRow.tongDiem).trim() !== "") {
                exam.tongDiem = Number(studentRow.tongDiem);
                exam.diemCu = Number(studentRow.tongDiem);
              }
            }
          }
        }
      } catch (eKq) {
        console.warn("Không thể tải điểm từ getTeacherResults:", eKq);
      }
    }

    // 3. Tái tạo lại câu trả lời học sinh đã chọn (studentAnswers & studentEssayAnswers) từ chiTietKetQua
    studentAnswers = localData.studentAnswers || {};
    if (Array.isArray(chiTietKetQua) && chiTietKetQua.length > 0) {
      chiTietKetQua.forEach(item => {
        const qId = item.qId;
        if (!qId) return;
        if (item.loai === "true_false" || (Array.isArray(item.chiTietY) && item.chiTietY.length > 0)) {
          if (!studentAnswers[qId] || typeof studentAnswers[qId] !== "object") {
            studentAnswers[qId] = {};
          }
          if (Array.isArray(item.chiTietY)) {
            item.chiTietY.forEach(y => {
              if (y.key) studentAnswers[qId][y.key] = y.traLoi;
            });
          }
        } else {
          if (item.traLoi !== undefined && item.traLoi !== null && item.traLoi !== "Chưa chọn" && item.traLoi !== "Chưa trả lời") {
            studentAnswers[qId] = item.traLoi;
          }
        }
      });
    }

    studentEssayAnswers = localData.studentEssayAnswers || {};
    if (Array.isArray(baiLamTuLuan) && baiLamTuLuan.length > 0) {
      baiLamTuLuan.forEach(eq => {
        const eqId = eq.id || eq.qId;
        if (eqId) {
          studentEssayAnswers[eqId] = eq.traLoi || eq.baiLam || eq.noiDungTraLoi || "";
        }
      });
    }

    // 4. Tính toán số câu đúng và điểm số từ chiTietKetQua máy chủ trả về
    let calculatedSoCauDung = 0;
    if (Array.isArray(chiTietKetQua) && chiTietKetQua.length > 0) {
      calculatedSoCauDung = chiTietKetQua.filter(it => it.dung === true).length;
    }

    let sumTNFromDetails = null;
    if (Array.isArray(chiTietKetQua) && chiTietKetQua.length > 0) {
      const hasDiemDat = chiTietKetQua.some(it => it.diemDat !== undefined && it.diemDat !== null);
      if (hasDiemDat) {
        sumTNFromDetails = Math.round(chiTietKetQua.reduce((s, it) => s + (Number(it.diemDat) || 0), 0) * 100) / 100;
      }
    }

    const essayList = getExamEssayQuestions(activeExam.tuLuan || exam.tuLuan);
    const hasEssayPart = (essayList.length > 0) || (Number(activeExam.soCauTuLuan) > 0) || (Number(exam.soCauTuLuan) > 0) || (Array.isArray(baiLamTuLuan) && baiLamTuLuan.length > 0) || !!((activeExam.tuLuan || exam.tuLuan) && ((activeExam.tuLuan || exam.tuLuan).noiDung || (activeExam.tuLuan || exam.tuLuan).linkForm));

    let rawScoreTN = null;
    if (exam.diemTN !== undefined && exam.diemTN !== null && exam.diemTN !== "") {
      rawScoreTN = Number(exam.diemTN);
    } else if (localData.diemTN !== undefined && localData.diemTN !== null && localData.diemTN !== "") {
      rawScoreTN = Number(localData.diemTN);
    } else if (sumTNFromDetails !== null) {
      rawScoreTN = sumTNFromDetails;
    } else if (!hasEssayPart) {
      rawScoreTN = (exam.diemCu !== null && exam.diemCu !== undefined) ? Number(exam.diemCu) : 0;
    } else {
      rawScoreTN = (exam.diemCu !== null && exam.diemCu !== undefined) ? Number(exam.diemCu) : 0;
    }

    let rawScoreTL = null;
    if (hasEssayPart) {
      if (exam.diemTL !== undefined && exam.diemTL !== null && String(exam.diemTL).trim() !== "" && !isNaN(Number(exam.diemTL))) {
        rawScoreTL = Number(exam.diemTL);
      } else if (localData.diemTL !== undefined && localData.diemTL !== null && String(localData.diemTL).trim() !== "" && !isNaN(Number(localData.diemTL))) {
        rawScoreTL = Number(localData.diemTL);
      }
    }

    let rawScoreTLN = null;
    if (exam.diemTLN !== undefined && exam.diemTLN !== null && String(exam.diemTLN).trim() !== "" && !isNaN(Number(exam.diemTLN))) {
      rawScoreTLN = Number(exam.diemTLN);
    } else if (localData.diemTLN !== undefined && localData.diemTLN !== null && String(localData.diemTLN).trim() !== "" && !isNaN(Number(localData.diemTLN))) {
      rawScoreTLN = Number(localData.diemTLN);
    }

    let resolvedScoreTong = null;
    if (!hasEssayPart && rawScoreTLN === null) {
      resolvedScoreTong = rawScoreTN;
    } else if (exam.tongDiem !== undefined && exam.tongDiem !== null && exam.tongDiem !== "" && !isNaN(Number(exam.tongDiem))) {
      resolvedScoreTong = Number(exam.tongDiem);
    } else if (localData.tongDiem !== undefined && localData.tongDiem !== null && localData.tongDiem !== "" && !isNaN(Number(localData.tongDiem))) {
      resolvedScoreTong = Number(localData.tongDiem);
    } else if ((rawScoreTL !== null || rawScoreTLN !== null) && rawScoreTN !== null) {
      resolvedScoreTong = Math.round((rawScoreTN + (rawScoreTL || 0) + (rawScoreTLN || 0)) * 100) / 100;
    } else if (exam.diemCu !== undefined && exam.diemCu !== null) {
      resolvedScoreTong = Number(exam.diemCu);
    } else {
      resolvedScoreTong = rawScoreTN;
    }

    let resolvedSoCauDung = calculatedSoCauDung;
    if (exam.soCauDungSaiCu && typeof exam.soCauDungSaiCu === "string" && exam.soCauDungSaiCu.includes("câu đúng")) {
      const parsedCount = parseInt(exam.soCauDungSaiCu, 10);
      if (!isNaN(parsedCount)) resolvedSoCauDung = parsedCount;
    } else if (!resolvedSoCauDung && localData.soCauDung !== undefined) {
      resolvedSoCauDung = localData.soCauDung;
    }

    const totalQuestions = (activeExam.cauHoi && activeExam.cauHoi.length > 0)
      ? activeExam.cauHoi.length
      : (localData.tongSoCau || (Array.isArray(chiTietKetQua) ? chiTietKetQua.length : 0));

    lastExamResult = {
      ...localData,
      success: true,
      diemTong: resolvedScoreTong,
      tongDiem: resolvedScoreTong,
      diemTracNghiem: rawScoreTN,
      diemTN: rawScoreTN,
      diemTuLuan: rawScoreTL,
      diemTL: rawScoreTL,
      diemTLN: rawScoreTLN,
      hasEssayPart: hasEssayPart,
      tongDiemTracNghiem: localData.tongDiemTracNghiem || (activeExam.cauHoi ? activeExam.cauHoi.reduce((sum, q) => sum + (Number(q.diem) || 1), 0) : (hasEssayPart ? 7 : 10)),
      soCauDung: resolvedSoCauDung,
      tongSoCau: totalQuestions,
      soCauDungSai: exam.soCauDungSaiCu || localData.soCauDungSai || `${resolvedSoCauDung}/${totalQuestions} câu đúng`,
      thoiGianNop: exam.thoiGianNopCu || localData.thoiGianNopCu || new Date().toLocaleString("vi-VN"),
      chiTietKetQua: chiTietKetQua,
      baiLamTuLuan: baiLamTuLuan,
      studentAnswers: studentAnswers,
      studentEssayAnswers: studentEssayAnswers,
      choXemLaiBai: true,
      choXemDiem: (exam.choXemDiem !== false)
    };

    // Lưu snapshot vào local để những lần mở sau tức thì
    try {
      saveLocalSubmittedExam(usernameHS, exam.maDe, {
        ...lastExamResult,
        cauHoi: activeExam.cauHoi,
        tuLuan: activeExam.tuLuan
      });
    } catch (eSave) {}

    openExamReviewModal();
  } catch (err) {
    console.error("Lỗi mở bài thi xem lại:", err);
    showToast("Lỗi", "Không thể mở xem lại bài thi: " + (err.message || err), "error", 4000);
  } finally {
    if (buttonElem) {
      buttonElem.dataset.isLoading = "false";
      buttonElem.disabled = false;
      buttonElem.style.pointerEvents = "";
      buttonElem.style.opacity = "";
      buttonElem.innerHTML = originalBtnHtml;
    }
  }
}

// ============================================================================
// 7. MODAL XEM LẠI CHI TIẾT BÀI LÀM & ĐÁP ÁN (DÀNH CHO CHẾ ĐỘ ÔN TẬP VÀ THI CHÍNH THỨC ĐÃ MỞ)
// ============================================================================
function openExamReviewModal() {
  if (!lastExamResult || !activeExam) {
    showToast("Thông báo", "Không tìm thấy dữ liệu bài thi để xem lại.", "warning");
    return;
  }

  const modal = document.getElementById("reviewExamModal");
  const modalTitle = document.getElementById("reviewModalExamTitle");
  const modalScoreStats = document.getElementById("reviewModalScoreStats");
  const modalBody = document.getElementById("reviewModalBody");

  const rawReviewScore = (lastExamResult.diemTN !== undefined && lastExamResult.diemTN !== null && lastExamResult.diemTN !== "")
    ? Number(lastExamResult.diemTN)
    : ((lastExamResult.diemTracNghiem !== undefined && lastExamResult.diemTracNghiem !== null && lastExamResult.diemTracNghiem !== "")
        ? Number(lastExamResult.diemTracNghiem)
        : Number(lastExamResult.diemTong || 0));
  const displayReviewScore = Math.round(rawReviewScore * 100) / 100;

  const questions = activeExam.cauHoi || [];
  const detailedList = lastExamResult.chiTietKetQua || [];
  const part1Questions = questions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const part2Questions = questions.filter(q => q.loaiCauHoi === "true_false");
  const partSaQuestions = questions.filter(q => q.loaiCauHoi === "short_answer");
  let essayList = getExamEssayQuestions(activeExam.tuLuan);
  if (essayList.length === 0 && Array.isArray(lastExamResult.baiLamTuLuan) && lastExamResult.baiLamTuLuan.length > 0) {
    essayList = lastExamResult.baiLamTuLuan;
  }
  const hasEssayPart = (lastExamResult.hasEssayPart !== undefined)
    ? lastExamResult.hasEssayPart
    : (essayList.length > 0 || Number(activeExam.soCauTuLuan) > 0 || !!(activeExam?.tuLuan && (activeExam.tuLuan.noiDung || activeExam.tuLuan.linkForm)));

  let rawTL = null;
  if (hasEssayPart) {
    rawTL = (lastExamResult.diemTL !== undefined && lastExamResult.diemTL !== null && String(lastExamResult.diemTL).trim() !== "" && !isNaN(Number(lastExamResult.diemTL)))
      ? Number(lastExamResult.diemTL)
      : ((lastExamResult.diemTuLuan !== undefined && lastExamResult.diemTuLuan !== null && String(lastExamResult.diemTuLuan).trim() !== "" && !isNaN(Number(lastExamResult.diemTuLuan)))
          ? Number(lastExamResult.diemTuLuan)
          : (activeExam.diemTL !== undefined && activeExam.diemTL !== null && String(activeExam.diemTL).trim() !== "" && !isNaN(Number(activeExam.diemTL)) ? Number(activeExam.diemTL) : null));
  }
  const hasGradedEssay = (rawTL !== null && rawTL !== undefined && !isNaN(rawTL));
  const displayTL = hasGradedEssay ? (Math.round(rawTL * 100) / 100) : null;

  const hasManualSaPart = partSaQuestions.some(q => {
    const det = detailedList.find(d => (d.qId || 0) == q.id);
    return q.cheDoCham === "thu_cong" || (det && (det.choChamThuCong === true || det.dung === null));
  });
  let rawTLN = null;
  if (lastExamResult.diemTLN !== undefined && lastExamResult.diemTLN !== null && String(lastExamResult.diemTLN).trim() !== "" && !isNaN(Number(lastExamResult.diemTLN))) {
    rawTLN = Number(lastExamResult.diemTLN);
  } else if (activeExam.diemTLN !== undefined && activeExam.diemTLN !== null && String(activeExam.diemTLN).trim() !== "" && !isNaN(Number(activeExam.diemTLN))) {
    rawTLN = Number(activeExam.diemTLN);
  }
  const hasGradedSa = (rawTLN !== null && rawTLN !== undefined && !isNaN(rawTLN));
  const displayTLN = hasGradedSa ? (Math.round(rawTLN * 100) / 100) : null;

  let maxTracNghiemScore = 0;
  if (lastExamResult.tongDiemTracNghiem !== undefined && lastExamResult.tongDiemTracNghiem !== null && Number(lastExamResult.tongDiemTracNghiem) > 0) {
    maxTracNghiemScore = Math.round(Number(lastExamResult.tongDiemTracNghiem) * 100) / 100;
  } else if (activeExam && Array.isArray(activeExam.cauHoi) && activeExam.cauHoi.length > 0) {
    maxTracNghiemScore = activeExam.cauHoi.reduce((sum, q) => sum + (Number(q.diem) || 1), 0);
    maxTracNghiemScore = Math.round(maxTracNghiemScore * 100) / 100;
  } else {
    maxTracNghiemScore = hasEssayPart ? 7 : 10;
  }

  let maxTuLuanScore = 0;
  if (essayList.length > 0) {
    maxTuLuanScore = essayList.reduce((sum, eq) => sum + (Number(eq.diem) || 0), 0);
    maxTuLuanScore = Math.round(maxTuLuanScore * 100) / 100;
  }
  if (hasEssayPart && maxTuLuanScore <= 0 && maxTracNghiemScore < 10) {
    maxTuLuanScore = Math.round((10 - maxTracNghiemScore) * 100) / 100;
  }

  const maxTotalScore = Math.round((maxTracNghiemScore + (hasEssayPart ? maxTuLuanScore : 0)) * 100) / 100 || 10;

  let displayTongDiem = 0;
  if (!hasEssayPart && !hasGradedSa) {
    displayTongDiem = displayReviewScore;
  } else if (lastExamResult.tongDiem !== undefined && lastExamResult.tongDiem !== null && lastExamResult.tongDiem !== "" && !isNaN(Number(lastExamResult.tongDiem))) {
    displayTongDiem = Math.round(Number(lastExamResult.tongDiem) * 100) / 100;
  } else if (hasGradedEssay || hasGradedSa) {
    displayTongDiem = Math.round((displayReviewScore + (rawTL || 0) + (rawTLN || 0)) * 100) / 100;
  } else {
    displayTongDiem = displayReviewScore;
  }

  if (modalTitle) modalTitle.textContent = `Chi Tiết Bài Làm: ${activeExam.tenKyThi || activeExam.maDe}`;
  const isAllowScore = (activeExam?.choXemDiem !== false && lastExamResult?.choXemDiem !== false);
  const isOfficial = isOfficialExamCheck(activeExam);
  const cheDoBadgeHtml = isOfficial
    ? `<strong style="color: #0284c7;">🔒 Thi chính thức (Xem lại sau thi)</strong>`
    : `<strong style="color: #059669;">📖 Ôn tập có đáp án</strong>`;

  if (modalScoreStats) {
    const tlnSegmentHtml = hasGradedSa
      ? ` | TL Ngắn (GV chấm): <strong style="color: #b45309;">✓ ${displayTLN} đ</strong>`
      : (hasManualSaPart ? ` | TL Ngắn: <strong style="color: #d97706; background: #fffbeb; padding: 1px 6px; border-radius: 4px; border: 1px solid #fde68a;">⏳ Chờ GV chấm</strong>` : "");
    if (!isAllowScore) {
      modalScoreStats.innerHTML = `Điểm số: <strong style="color: #b45309;">🔒 Giáo viên đã khóa xem điểm</strong> | Đúng: <strong style="color: #16a34a;">Đã bảo mật</strong> | Chế độ: ${cheDoBadgeHtml}`;
    } else if (hasEssayPart) {
      if (hasGradedEssay) {
        modalScoreStats.innerHTML = `Điểm TN: <strong style="color: #2563eb;">${displayReviewScore} / ${maxTracNghiemScore} đ</strong> (<span style="color: #16a34a; font-weight: 600;">${lastExamResult.soCauDung || 0}/${lastExamResult.tongSoCau || 0} câu đúng</span>)${tlnSegmentHtml} | Điểm TL: <strong style="color: #059669;">✓ ${displayTL}${maxTuLuanScore > 0 ? ` / ${maxTuLuanScore}` : ''} đ</strong> | Tổng điểm: <strong style="color: #7c3aed; font-size: 0.95rem; background: #f5f3ff; padding: 2px 8px; border-radius: 6px; border: 1px solid #ddd6fe;">🎯 ${displayTongDiem} / ${maxTotalScore} đ</strong> | Chế độ: ${cheDoBadgeHtml}`;
      } else {
        modalScoreStats.innerHTML = `Điểm TN: <strong style="color: #2563eb;">${displayReviewScore} / ${maxTracNghiemScore} đ</strong> (<span style="color: #16a34a; font-weight: 600;">${lastExamResult.soCauDung || 0}/${lastExamResult.tongSoCau || 0} câu đúng</span>)${tlnSegmentHtml} | Điểm TL: <strong style="color: #d97706; background: #fffbeb; padding: 1px 6px; border-radius: 4px; border: 1px solid #fde68a;">⏳ Chờ GV chấm${maxTuLuanScore > 0 ? ` (Tối đa ${maxTuLuanScore} đ)` : ''}</strong> | Tổng điểm: <strong style="color: #2563eb;">${displayTongDiem} đ</strong> <span style="color: #d97706; font-size: 0.82rem;">(+ Chờ điểm TL)</span> | Chế độ: ${cheDoBadgeHtml}`;
      }
    } else if (hasManualSaPart || hasGradedSa) {
      modalScoreStats.innerHTML = `Điểm Tự động: <strong style="color: #2563eb;">${displayReviewScore} / ${maxTracNghiemScore} đ</strong>${tlnSegmentHtml} | Tổng điểm: <strong style="color: #7c3aed; font-size: 0.95rem; background: #f5f3ff; padding: 2px 8px; border-radius: 6px; border: 1px solid #ddd6fe;">🎯 ${displayTongDiem} đ</strong> | Chế độ: ${cheDoBadgeHtml}`;
    } else {
      modalScoreStats.innerHTML = `Điểm số: <strong style="color: #2563eb; font-size: 0.95rem;">🎯 ${displayReviewScore} / ${maxTracNghiemScore} đ</strong> | Đúng: <strong style="color: #16a34a;">${lastExamResult.soCauDung || 0}/${lastExamResult.tongSoCau || 0}</strong> câu | Chế độ: ${cheDoBadgeHtml}`;
    }
  }

  modalBody.innerHTML = "";
  modalBody.scrollTop = 0;

  // Render Phần I trong modal
  if (part1Questions.length > 0) {
    const p1Hdr = document.createElement("div");
    p1Hdr.className = "student-section-header part-1";
    p1Hdr.style.margin = "0.75rem 0";
    p1Hdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">PHẦN I: TRẮC NGHIỆM NHIỀU LỰA CHỌN</div>
      </div>
      <div class="section-hdr-badge">${part1Questions.length} câu</div>
    `;
    modalBody.appendChild(p1Hdr);

    part1Questions.forEach(q => renderReviewQuestionCard(q, detailedList, modalBody));
  }

  // Render Phần II trong modal
  if (part2Questions.length > 0) {
    const p2Hdr = document.createElement("div");
    p2Hdr.className = "student-section-header part-2";
    p2Hdr.style.margin = "1.25rem 0 0.75rem";
    p2Hdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">PHẦN II: TRẮC NGHIỆM ĐÚNG / SAI</div>
      </div>
      <div class="section-hdr-badge">${part2Questions.length} câu</div>
    `;
    modalBody.appendChild(p2Hdr);

    part2Questions.forEach(q => renderReviewQuestionCard(q, detailedList, modalBody));
  }

  // Render Phần III Trả lời ngắn trong modal
  if (partSaQuestions.length > 0) {
    const pSaHdr = document.createElement("div");
    pSaHdr.className = "student-section-header part-sa";
    pSaHdr.style.margin = "1.25rem 0 0.75rem";
    pSaHdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">PHẦN III: TRẮC NGHIỆM TRẢ LỜI NGẮN</div>
      </div>
      <div class="section-hdr-badge">${partSaQuestions.length} câu</div>
    `;
    modalBody.appendChild(pSaHdr);

    partSaQuestions.forEach(q => renderReviewQuestionCard(q, detailedList, modalBody));
  }

  // Render Phần Tự luận trong modal (Chỉ hiển thị khi đề thi thực sự có phần tự luận)
  if (hasEssayPart && essayList.length > 0) {
    const essayReviewLabel = partSaQuestions.length > 0 ? "PHẦN IV" : "PHẦN III";
    const p3Hdr = document.createElement("div");
    p3Hdr.className = "student-section-header part-3";
    p3Hdr.style.margin = "1.25rem 0 0.75rem";
    const essayDescText = hasGradedEssay
      ? `Giáo viên đã chấm điểm tự luận (${displayTL}${maxTuLuanScore > 0 ? `/${maxTuLuanScore}` : ''} đ) và cập nhật vào tổng điểm bài thi của bạn. Bên dưới hiển thị bài làm và đáp án đúng để bạn đối chiếu, học bài.`
      : `Bài làm tự luận của bạn sẽ được giáo viên chấm thủ công. Bên dưới có hiển thị đáp án đúng để bạn ôn tập, học bài.`;
    p3Hdr.innerHTML = `
      <div class="section-hdr-left">
        <div class="section-hdr-title">${essayReviewLabel}: BÀI LÀM TỰ LUẬN</div>
        <div class="section-hdr-desc">${essayDescText}</div>
      </div>
      <div class="section-hdr-badge">${essayList.length} câu</div>
    `;
    modalBody.appendChild(p3Hdr);

    const studentSavedEssays = (lastExamResult && lastExamResult.baiLamTuLuan) ? lastExamResult.baiLamTuLuan : studentEssayAnswers;

    essayList.forEach((item, idx) => {
      const essayId = item.id || (idx + 1);
      let studentAnsText = "";
      if (studentSavedEssays) {
        if (Array.isArray(studentSavedEssays)) {
          const found = studentSavedEssays.find(e => (e.id || 0) == essayId);
          if (found) studentAnsText = found.baiLam || found.traLoi || "";
        } else if (typeof studentSavedEssays === "object") {
          studentAnsText = studentSavedEssays[essayId] || studentSavedEssays[String(essayId)] || "";
        }
      }
      studentAnsText = String(studentAnsText || "").trim();

      // Tìm đáp án tự luận chuẩn để học sinh ôn tập, học bài
      let correctModelAns = item.dapAn || item.dapAnDung || "";
      if (!correctModelAns && Array.isArray(lastExamResult?.baiLamTuLuan)) {
        const found = lastExamResult.baiLamTuLuan.find(e => (e.id || 0) == essayId);
        if (found && (found.dapAn || found.dapAnDung)) correctModelAns = found.dapAn || found.dapAnDung;
      }
      if (!correctModelAns && Array.isArray(lastExamResult?.danhSachCauHoiTuLuan)) {
        const found = lastExamResult.danhSachCauHoiTuLuan.find(e => (e.id || 0) == essayId);
        if (found && (found.dapAn || found.dapAnDung)) correctModelAns = found.dapAn || found.dapAnDung;
      }
      if (!correctModelAns && activeExam?.tuLuan?.danhSachCauHoi) {
        const found = activeExam.tuLuan.danhSachCauHoi.find(e => (e.id || 0) == essayId);
        if (found && (found.dapAn || found.dapAnDung)) correctModelAns = found.dapAn || found.dapAnDung;
      }

      const card = document.createElement("div");
      card.className = "review-essay-card";
      card.style.marginBottom = "1.25rem";

      const pointBadge = (item.diem !== undefined && item.diem !== null && Number(item.diem) > 0)
        ? `<span class="q-badge-points" style="background: #ecfdf5; color: #047857; border-color: #a7f3d0;">${item.diem} điểm</span>`
        : '';

      const modelAnswerHtml = correctModelAns ? `
        <div class="review-essay-correct-ans-box">
          <div class="review-essay-correct-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Đáp án câu tự luận đúng (Dành cho ôn tập & học bài):</span>
          </div>
          <div class="review-essay-correct-content">${escapeHtml(correctModelAns)}</div>
        </div>
      ` : `
        <div class="review-essay-correct-ans-box" style="background: #f8fafc; border-color: #e2e8f0;">
          <div class="review-essay-correct-title" style="color: #64748b;">
            <span>💡 Đáp án câu tự luận đúng:</span>
          </div>
          <div style="font-size: 0.88rem; color: #94a3b8; font-style: italic;">Giáo viên chưa cập nhật đáp án mẫu cho câu tự luận này.</div>
        </div>
      `;

      const essayBadgeHtml = hasGradedEssay
        ? `<span class="review-badge-status" style="background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; font-weight: 700;">✓ Tự luận - GV đã chấm</span>`
        : `<span class="review-badge-status" style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a; font-weight: 700;">⏳ Tự luận - Chờ GV chấm</span>`;

      card.innerHTML = `
        <div class="review-q-header">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span style="font-weight: 800; font-size: 0.95rem; color: #064e3b;">Câu ${essayId} (Tự luận)</span>
            ${pointBadge}
          </div>
          ${essayBadgeHtml}
        </div>
        <div style="line-height: 1.55; margin-bottom: 0.75rem;">${renderEssayContentWithImage(item.noiDung, item.hinhAnh, item.viTriHinhAnh, essayId, { lightboxHandler: "window.openStudentImageModal && window.openStudentImageModal(this.src, 'Hình minh họa Câu " + essayId + " (Tự luận)')" })}</div>
        </div>
        <div style="font-size: 0.85rem; font-weight: 700; color: #475569; margin-bottom: 0.35rem;">✍️ Bài làm của bạn:</div>
        <div class="review-essay-student-ans">
          ${studentAnsText ? escapeHtml(studentAnsText) : '<em style="color: #94a3b8;">(Thí sinh chưa nhập câu trả lời cho câu hỏi này)</em>'}
        </div>
        ${modelAnswerHtml}
      `;
      modalBody.appendChild(card);
    });
  }

  modal.style.display = "flex";
  modal.setAttribute("aria-hidden", "false");
}

function renderReviewQuestionCard(q, detailedList, container) {
  const qId = q.id;
  const isTf = q.loaiCauHoi === "true_false";
  const isSa = q.loaiCauHoi === "short_answer";
  const detail = detailedList.find(d => (d.qId || 0) == qId);
  const isAllowScore = (activeExam?.choXemDiem !== false && lastExamResult?.choXemDiem !== false);

  const card = document.createElement("div");
  card.className = "review-q-card";
  card.style.marginBottom = "1rem";

  let statusBadgeHtml = "";
  if (isTf) {
    const earned = detail ? detail.diemDat : 0;
    const maxPts = detail ? detail.diemToiDa : (q.diem || 1);
    if (earned === maxPts && maxPts > 0) {
      card.classList.add("is-correct");
      statusBadgeHtml = isAllowScore 
        ? `<span class="review-badge-status correct">✓ Đúng trọn vẹn (${earned}/${maxPts}đ)</span>`
        : `<span class="review-badge-status correct">✓ Đúng trọn vẹn</span>`;
    } else if (earned > 0) {
      card.classList.add("is-partial");
      statusBadgeHtml = isAllowScore 
        ? `<span class="review-badge-status partial">⚡ Đúng 1 phần (${earned}/${maxPts}đ)</span>`
        : `<span class="review-badge-status partial">⚡ Đúng 1 phần</span>`;
    } else {
      card.classList.add("is-wrong");
      statusBadgeHtml = isAllowScore 
        ? `<span class="review-badge-status wrong">✗ Chưa đạt (${earned}/${maxPts}đ)</span>`
        : `<span class="review-badge-status wrong">✗ Chưa đạt</span>`;
    }
  } else if (isSa) {
    const isManual = q.cheDoCham === "thu_cong" || (detail && (detail.choChamThuCong === true || detail.dung === null));
    const maxPts = q.diem !== undefined ? q.diem : 0.5;
    if (isManual && (!detail || detail.dung === null)) {
      card.classList.add("is-partial");
      statusBadgeHtml = isAllowScore
        ? `<span class="review-badge-status" style="background: #fef3c7; color: #92400e; border: 1px solid #fcd34d;">⏳ Chờ GV chấm thủ công (Tối đa ${maxPts}đ)</span>`
        : `<span class="review-badge-status" style="background: #fef3c7; color: #92400e; border: 1px solid #fcd34d;">✍️ GV chấm thủ công</span>`;
    } else {
      const isCorrect = detail ? !!detail.dung : isShortAnswerMatch(studentAnswers[qId], q.dapAnDung || "");
      if (isCorrect) {
        card.classList.add("is-correct");
        statusBadgeHtml = isAllowScore
          ? `<span class="review-badge-status correct">✓ Đúng (+${maxPts}đ)</span>`
          : `<span class="review-badge-status correct">✓ Đúng</span>`;
      } else {
        card.classList.add("is-wrong");
        statusBadgeHtml = isAllowScore
          ? `<span class="review-badge-status wrong">✗ Sai (0/${maxPts}đ)</span>`
          : `<span class="review-badge-status wrong">✗ Sai</span>`;
      }
    }
  } else {
    const isCorrect = detail ? detail.dung : (studentAnswers[qId] && String(studentAnswers[qId]).toUpperCase() === String(q.dapAnDung).toUpperCase());
    const maxPts = q.diem !== undefined ? q.diem : 1;
    if (isCorrect) {
      card.classList.add("is-correct");
      statusBadgeHtml = isAllowScore 
        ? `<span class="review-badge-status correct">✓ Đúng (+${maxPts}đ)</span>`
        : `<span class="review-badge-status correct">✓ Đúng</span>`;
    } else {
      card.classList.add("is-wrong");
      statusBadgeHtml = isAllowScore 
        ? `<span class="review-badge-status wrong">✗ Sai (0/${maxPts}đ)</span>`
        : `<span class="review-badge-status wrong">✗ Sai</span>`;
    }
  }

  let qBodyHtml = "";
  if (isTf) {
    const subItems = q.y || [];
    const userAnswersMap = studentAnswers[qId] || {};
    const subDetails = (detail && detail.chiTietY) ? detail.chiTietY : [];

    qBodyHtml = `
      <table class="review-tf-table">
        <thead>
          <tr>
            <th style="width: 45px; text-align: center;">Ý</th>
            <th>Nội dung nhận định</th>
            <th style="width: 110px; text-align: center;">Bạn chọn</th>
            <th style="width: 110px; text-align: center;">Đáp án chuẩn</th>
            <th style="width: 90px; text-align: center;">Kết quả</th>
          </tr>
        </thead>
        <tbody>
    `;

    subItems.forEach(sub => {
      const subDet = subDetails.find(d => d.key === sub.key);
      let userRaw = null;
      if (userAnswersMap && userAnswersMap[sub.key] !== undefined && userAnswersMap[sub.key] !== null && userAnswersMap[sub.key] !== "") {
        userRaw = userAnswersMap[sub.key];
      } else if (subDet && subDet.traLoi !== undefined && subDet.traLoi !== null && subDet.traLoi !== "") {
        userRaw = subDet.traLoi;
      }
      const hasUserAns = (userRaw !== null);
      const userBool = hasUserAns ? parseBooleanVal(userRaw) : null;
      const userChoice = hasUserAns ? (userBool ? "Đúng" : "Sai") : "Chưa chọn";

      let isMatch = false;
      if (subDet && typeof subDet.dung === "boolean") {
        isMatch = subDet.dung;
      }

      let expectedBool = null;
      if (subDet && subDet.dapAnChuan !== undefined && subDet.dapAnChuan !== null) {
        expectedBool = parseBooleanVal(subDet.dapAnChuan);
      } else if (sub.dung !== undefined && sub.dung !== null) {
        expectedBool = parseBooleanVal(sub.dung);
      } else if (subDet && typeof subDet.dung === "boolean" && userBool !== null) {
        expectedBool = subDet.dung ? userBool : !userBool;
      }

      if (!subDet && userBool !== null && expectedBool !== null) {
        isMatch = (userBool === expectedBool);
      }

      const expectedChoice = (expectedBool !== null) ? (expectedBool ? "Đúng" : "Sai") : "Chưa rõ";
      const expectedColor = expectedChoice === "Đúng" ? "#166534" : (expectedChoice === "Sai" ? "#b91c1c" : "#64748b");
      const expectedBg = expectedChoice === "Đúng" ? "#dcfce7" : (expectedChoice === "Sai" ? "#fee2e2" : "#f1f5f9");

      qBodyHtml += `
        <tr style="background: ${isMatch ? '#f0fdf4' : '#fef2f2'}; border-bottom: 1px solid #e2e8f0;">
          <td style="text-align: center; font-weight: 700; color: #475569;">${sub.key})</td>
          <td style="color: #1e293b; line-height: 1.45;">${sub.noiDung}</td>
          <td style="text-align: center; font-weight: 700; color: ${userChoice === 'Chưa chọn' ? '#94a3b8' : (isMatch ? '#16a34a' : '#dc2626')};">
            ${userChoice}
          </td>
          <td style="text-align: center;">
            <span style="font-weight: 800; color: ${expectedColor}; background: ${expectedBg}; padding: 0.15rem 0.55rem; border-radius: 4px; display: inline-block;">
              ${expectedChoice}
            </span>
          </td>
          <td style="text-align: center;">
            ${isMatch ? '<span style="color: #16a34a; font-weight: 700; background: #dcfce7; padding: 0.15rem 0.45rem; border-radius: 4px;">✓ Khớp</span>' : '<span style="color: #dc2626; font-weight: 700; background: #fee2e2; padding: 0.15rem 0.45rem; border-radius: 4px;">✗ Lệch</span>'}
          </td>
        </tr>
      `;
    });

    qBodyHtml += `</tbody></table>`;
  } else if (isSa) {
    const userChoice = (studentAnswers[qId] && String(studentAnswers[qId]).trim())
      ? String(studentAnswers[qId]).trim()
      : (detail && detail.traLoi && detail.traLoi !== "Chưa trả lời" ? detail.traLoi : "");
    const correctAns = (detail && detail.dapAnDung) ? detail.dapAnDung : (q.dapAnDung || "");
    const isManual = q.cheDoCham === "thu_cong" || (detail && (detail.choChamThuCong === true || detail.dung === null));
    const isCorrect = isManual && (!detail || detail.dung === null)
      ? null
      : (detail ? !!detail.dung : isShortAnswerMatch(userChoice, correctAns));

    qBodyHtml = `
      ${q.hinhAnh ? `<div style="text-align:center;margin:0.5rem 0;"><img src="${q.hinhAnh}" alt="Ảnh Câu ${qId}" style="max-height:200px;max-width:100%;border-radius:6px;border:1px solid #cbd5e1;"></div>` : ''}
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.65rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem 1rem; margin-top: 0.4rem;">
        <div>
          <div style="font-size: 0.78rem; color: #64748b; font-weight: 600;">Câu trả lời của bạn:</div>
          <div style="font-size: 0.98rem; font-weight: 800; color: ${isCorrect === null ? '#0f766e' : (isCorrect ? '#16a34a' : '#dc2626')}; margin-top: 2px;">
            ${userChoice ? escapeHtml(userChoice) : '<em style="color: #94a3b8; font-weight: 500;">(Chưa nhập đáp án)</em>'}
          </div>
        </div>
        <div>
          <div style="font-size: 0.78rem; color: #64748b; font-weight: 600;">${isManual ? '💡 Đáp án gợi ý / Tham khảo:' : '★ Đáp án đúng chuẩn:'}</div>
          <div style="font-size: 0.98rem; font-weight: 800; color: #059669; margin-top: 2px;">
            ${correctAns ? escapeHtml(correctAns) : (isManual ? '<em style="color: #64748b;">(GV chấm trực tiếp từ bài làm)</em>' : '<em style="color: #94a3b8;">--</em>')}
          </div>
        </div>
      </div>
    `;
  } else {
    const userChoice = studentAnswers[qId] || (detail ? detail.traLoi : "Chưa chọn");
    const correctAns = (detail && detail.dapAnDung) ? detail.dapAnDung : (q.dapAnDung || "");

    qBodyHtml = `<div class="review-options-list">`;
    (q.luaChon || []).forEach(opt => {
      const isCorrectKey = String(opt.key).toUpperCase() === String(correctAns).toUpperCase();
      const isUserKey = String(opt.key).toUpperCase() === String(userChoice).toUpperCase();

      let itemClass = "review-opt-item";
      let markLabel = "";

      if (isCorrectKey && isUserKey) {
        itemClass += " correct-answer user-correct";
        markLabel = `<span style="font-size: 0.78rem; font-weight: 700; color: #16a34a; background: #dcfce7; padding: 0.2rem 0.5rem; border-radius: 4px;">✓ Bạn chọn đúng</span>`;
      } else if (isCorrectKey) {
        itemClass += " correct-answer";
        markLabel = `<span style="font-size: 0.78rem; font-weight: 700; color: #065f46; background: #a7f3d0; padding: 0.2rem 0.5rem; border-radius: 4px;">★ Đáp án đúng</span>`;
      } else if (isUserKey) {
        itemClass += " user-wrong";
        markLabel = `<span style="font-size: 0.78rem; font-weight: 700; color: #dc2626; background: #fee2e2; padding: 0.2rem 0.5rem; border-radius: 4px;">✗ Bạn đã chọn câu này</span>`;
      }

      qBodyHtml += `
                <div class="${itemClass}">
          <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
            <span style="font-weight: 800; width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.06); font-size: 0.85rem; flex-shrink: 0;">
              ${opt.key}
            </span>
            ${opt.hinhAnh ? `
              <div style="display: inline-flex; align-items: center; margin: 0 4px;">
                <img src="${opt.hinhAnh}" alt="Ảnh phương án ${opt.key}" style="max-height: 48px; max-width: 140px; object-fit: contain; border-radius: 4px; border: 1.5px solid #cbd5e1; background: #ffffff; padding: 2px; cursor: zoom-in;" onclick="event.stopPropagation(); window.openStudentImageModal && window.openStudentImageModal(this.src, 'Hình phương án ${opt.key} (Câu ${qId})')" title="Bấm vào để xem ảnh lớn hơn">
              </div>
            ` : ''}
            ${(opt.noiDung || '').trim() ? `<span>${escapeHtml((opt.noiDung || '').trim())}</span>` : ''}
          </div>
          <div>${markLabel}</div>
        </div>
      `;
    });
    qBodyHtml += `</div>`;
  }

  card.innerHTML = `
    <div class="review-q-header">
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <span style="font-weight: 800; font-size: 0.95rem; color: #0f172a;">Câu ${qId}</span>
        <span style="font-size: 0.75rem; color: #64748b; background: #e2e8f0; padding: 0.15rem 0.45rem; border-radius: 4px;">${isTf ? 'Đúng/Sai nhiều ý' : (isSa ? 'Trả lời ngắn' : 'Trắc nghiệm 4 lựa chọn')}</span>
      </div>
      ${statusBadgeHtml}
    </div>
    <div style="font-size: 0.95rem; font-weight: 600; color: #1e293b; margin-bottom: 0.5rem; line-height: 1.5; white-space: pre-wrap !important; word-break: break-word;">${q.noiDung}</div>
    ${qBodyHtml}
  `;

  container.appendChild(card);
}

function closeExamReviewModal() {
  const modal = document.getElementById("reviewExamModal");
  if (modal) {
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
  }
}


// ============================================================================
// HỆ THỐNG MENU TÀI KHOẢN, THÔNG TIN CÁ NHÂN & ĐỔI MẬT KHẨU HỌC SINH
// ============================================================================
function initStudentAccountDropdownAndModals() {
  const trigger = document.getElementById("userProfileTrigger");
  const dropdown = document.getElementById("userDropdownMenu");

  // 1. Toggle mở / đóng dropdown
  if (trigger && dropdown) {
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dropdown.classList.contains("show");
      if (isOpen) {
        dropdown.classList.remove("show");
        trigger.classList.remove("active");
      } else {
        dropdown.classList.add("show");
        trigger.classList.add("active");
      }
    });

    document.addEventListener("click", (e) => {
      if (!dropdown.contains(e.target) && !trigger.contains(e.target)) {
        dropdown.classList.remove("show");
        trigger.classList.remove("active");
      }
    });
  }

  // 2. Modal Thông tin cá nhân Học sinh
  const btnOpenProfile = document.getElementById("btnOpenProfileModal");
  const modalProfile = document.getElementById("modalStudentProfile");
  const btnCloseProfile = document.getElementById("btnCloseProfileModal");
  const btnCloseProfileBottom = document.getElementById("btnCloseProfileModalBottom");
  const btnSwitchToChangePwd = document.getElementById("btnSwitchToChangePwdModal");

  function openStudentProfile() {
    if (dropdown) dropdown.classList.remove("show");
    if (trigger) trigger.classList.remove("active");
    if (!currentStudent) return;

    const elUser = document.getElementById("profileModalUsername");
    const elName = document.getElementById("profileModalFullName");
    const elClass = document.getElementById("profileModalClass");
    const elSchool = document.getElementById("profileModalSchool");
    const elDob = document.getElementById("profileModalDob");
    const elGender = document.getElementById("profileModalGender");
    const elTopName = document.getElementById("modalProfileFullName");
    const elAvatar = document.getElementById("modalHsAvatarLarge");

    const fullName = currentStudent.hoTen || currentStudent.username || "Học Sinh";
    if (elUser) elUser.textContent = currentStudent.username || "--";
    if (elName) elName.textContent = fullName;
    if (elClass) elClass.textContent = currentStudent.lop || "--";
    if (elSchool) elSchool.textContent = currentStudent.truong || "Hệ thống chung";
    if (elDob) elDob.textContent = (typeof formatDob === "function" ? formatDob(currentStudent.ngaySinh) : currentStudent.ngaySinh) || "--";
    if (elGender) elGender.textContent = currentStudent.gioiTinh || "--";
    if (elTopName) elTopName.textContent = fullName;
    if (elAvatar) elAvatar.textContent = (fullName.slice(0, 2) || "HS").toUpperCase();

    if (modalProfile) modalProfile.style.display = "flex";
  }

  function closeStudentProfile() {
    if (modalProfile) modalProfile.style.display = "none";
  }

  if (btnOpenProfile) btnOpenProfile.addEventListener("click", openStudentProfile);
  if (btnCloseProfile) btnCloseProfile.addEventListener("click", closeStudentProfile);
  if (btnCloseProfileBottom) btnCloseProfileBottom.addEventListener("click", closeStudentProfile);
  if (modalProfile) {
    modalProfile.addEventListener("click", (e) => {
      if (e.target === modalProfile) closeStudentProfile();
    });
  }

  // 3. Modal Đổi Mật Khẩu Học sinh
  const btnOpenChangePwd = document.getElementById("btnOpenChangePassModal");
  const modalChangePwd = document.getElementById("modalStudentChangePassword");
  const btnCloseChangePwd = document.getElementById("btnCloseChangePassModal");
  const btnCancelChangePwd = document.getElementById("btnCancelStudentChangePwd");
  const btnSaveChangePwd = document.getElementById("btnSaveStudentPassword");
  const alertBox = document.getElementById("studentPwdAlertBox");

  function openStudentChangePwd() {
    if (dropdown) dropdown.classList.remove("show");
    if (trigger) trigger.classList.remove("active");
    closeStudentProfile();

    const inpOld = document.getElementById("inputStudentOldPassword") || document.getElementById("inputOldPassword");
    const inpNew = document.getElementById("inputStudentNewPassword") || document.getElementById("inputNewPassword");
    const inpConfirm = document.getElementById("inputStudentConfirmNewPassword") || document.getElementById("inputConfirmNewPassword");
    if (inpOld) inpOld.value = "";
    if (inpNew) inpNew.value = "";
    if (inpConfirm) inpConfirm.value = "";
    if (alertBox) {
      alertBox.style.display = "none";
      alertBox.textContent = "";
    }

    if (modalChangePwd) modalChangePwd.style.display = "flex";
    if (inpOld) setTimeout(() => inpOld.focus(), 150);
  }

  function closeStudentChangePwd() {
    if (modalChangePwd) modalChangePwd.style.display = "none";
  }

  if (btnOpenChangePwd) btnOpenChangePwd.addEventListener("click", openStudentChangePwd);
  if (btnSwitchToChangePwd) btnSwitchToChangePwd.addEventListener("click", openStudentChangePwd);
  if (btnCloseChangePwd) btnCloseChangePwd.addEventListener("click", closeStudentChangePwd);
  if (btnCancelChangePwd) btnCancelChangePwd.addEventListener("click", closeStudentChangePwd);
  if (modalChangePwd) {
    modalChangePwd.addEventListener("click", (e) => {
      if (e.target === modalChangePwd) closeStudentChangePwd();
    });
  }

  // 4. Toggle Eye cho ô mật khẩu
  document.querySelectorAll(".btn-toggle-eye").forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute("data-target");
      const targetInp = document.getElementById(targetId);
      if (targetInp) {
        const isPwd = targetInp.type === "password";
        targetInp.type = isPwd ? "text" : "password";
        btn.innerHTML = isPwd 
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
      }
    };
  });

  // 5. Nút Đăng xuất trong Dropdown
  const btnLogoutDrop = document.getElementById("btnLogoutDropdown");
  if (btnLogoutDrop) {
    btnLogoutDrop.addEventListener("click", () => {
      if (confirm("Bạn có chắc chắn muốn đăng xuất khỏi cổng Học Sinh?")) {
        localStorage.removeItem("currentUser");
    localStorage.removeItem("userRole");
    localStorage.removeItem("student_gas_api_url");
    localStorage.removeItem("student_gas_api_url");
        window.location.href = "index.html";
      }
    });
  }

  // 6. Xử lý Lưu Đổi Mật Khẩu
  if (btnSaveChangePwd) {
    btnSaveChangePwd.addEventListener("click", async () => {
      const inpOld = document.getElementById("inputStudentOldPassword") || document.getElementById("inputOldPassword");
      const inpNew = document.getElementById("inputStudentNewPassword") || document.getElementById("inputNewPassword");
      const inpConfirm = document.getElementById("inputStudentConfirmNewPassword") || document.getElementById("inputConfirmNewPassword");

      const oldPassword = inpOld ? inpOld.value.trim() : "";
      const newPassword = inpNew ? inpNew.value.trim() : "";
      const confirmPassword = inpConfirm ? inpConfirm.value.trim() : "";

      const showAlert = (msg) => {
        if (alertBox) {
          alertBox.textContent = msg;
          alertBox.style.display = "block";
        } else {
          showToast("Lỗi nhập liệu", msg, "warning");
        }
      };

      if (!oldPassword) {
        showAlert("Vui lòng nhập mật khẩu hiện tại!");
        if (inpOld) inpOld.focus();
        return;
      }

      if (!newPassword) {
        showAlert("Vui lòng nhập mật khẩu mới!");
        if (inpNew) inpNew.focus();
        return;
      }

      if (newPassword.length < 3) {
        showAlert("Mật khẩu mới phải có ít nhất 3 ký tự!");
        if (inpNew) inpNew.focus();
        return;
      }

      if (newPassword !== confirmPassword) {
        showAlert("Xác nhận mật khẩu mới không khớp!");
        if (inpConfirm) inpConfirm.focus();
        return;
      }

      if (alertBox) alertBox.style.display = "none";

      const origHtml = btnSaveChangePwd.innerHTML;
      btnSaveChangePwd.disabled = true;
      btnSaveChangePwd.innerHTML = '<span>Đang lưu lên Sheets...</span><div class="save-pwd-spinner" style="display:inline-block; width:14px; height:14px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite;"></div>';

      try {
        let res = null;
        try {
          const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({
              action: "updateStudentPassword",
              usernameHS: currentStudent.username,
              oldPassword: oldPassword,
              newPassword: newPassword
            })
          });
          const text = await response.text();
          if (text && !text.trim().startsWith("<")) {
            res = JSON.parse(text);
          }
        } catch (postErr) {
          console.warn("POST updateStudentPassword failed, attempting GET fallback...", postErr);
        }

        if (!res || !res.success) {
          const getUrl = API_URL + "?action=updateStudentPassword&usernameHS=" + encodeURIComponent(currentStudent.username) + "&oldPassword=" + encodeURIComponent(oldPassword) + "&newPassword=" + encodeURIComponent(newPassword) + "&_t=" + Date.now();
          const getRes = await fetch(getUrl);
          const getTxt = await getRes.text();
          if (getTxt && !getTxt.trim().startsWith("<")) {
            res = JSON.parse(getTxt);
          }
        }

        if (res && res.success) {
          showToast("Thành công", res.message || "Đã đổi mật khẩu và cập nhật lên Google Sheets thành công!", "success", 4000);
          if (currentStudent) {
            currentStudent.password = newPassword;
            try {
              localStorage.setItem("currentUser", JSON.stringify(currentStudent));
            } catch (e) {}
          }
          closeStudentChangePwd();
        } else {
          showAlert(res ? res.message : "Mật khẩu hiện tại không chính xác hoặc không thể cập nhật!");
          showToast("Đổi mật khẩu thất bại", res ? res.message : "Mật khẩu hiện tại không chính xác!", "error", 5000);
        }
      } catch (err) {
        console.error("Lỗi khi gọi API đổi mật khẩu học sinh:", err);
        showAlert("Không thể kết nối đến máy chủ Google Sheets. Vui lòng kiểm tra lại mạng!");
        showToast("Lỗi kết nối", "Không thể kết nối đến máy chủ Google Sheets.", "error", 5000);
      } finally {
        btnSaveChangePwd.disabled = false;
        btnSaveChangePwd.innerHTML = origHtml;
      }
    });
  }
}
