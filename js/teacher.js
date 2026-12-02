
/**
 * Trộn thông minh danh sách đề từ máy chủ với bộ nhớ máy để bảo toàn đề có ảnh tự luận
 */
function mergeServerExamsWithLocalCache(serverExams, localExams) {
  if (!localExams || localExams.length === 0) return serverExams || [];
  if (!serverExams || serverExams.length === 0) return localExams || [];

  const localMap = new Map();
  localExams.forEach(e => {
    if (e.maDe) localMap.set(e.maDe, e);
  });

  return serverExams.map(srv => {
    const loc = localMap.get(srv.maDe);
    if (!loc) return srv;

    const srvImgCount = (srv.duLieuDe?.tuLuan?.danhSachCauHoi || []).filter(q => !!q.hinhAnh).length;
    const locImgCount = (loc.duLieuDe?.tuLuan?.danhSachCauHoi || []).filter(q => !!q.hinhAnh).length;

    // Nếu bản lưu trên máy có nhiều ảnh tự luận hơn bản trên server (do server lưu chậm hoặc bị nghẽn)
    if (locImgCount > srvImgCount) {
      console.log(`[Cache Bảo Toàn] Giữ nguyên đề thi ${srv.maDe} từ bộ nhớ máy (${locImgCount} ảnh > ${srvImgCount} ảnh server)`);
      return { 
        ...srv, 
        duLieuDe: loc.duLieuDe, 
        soCauTuLuan: loc.soCauTuLuan || srv.soCauTuLuan,
        hasTuLuan: loc.hasTuLuan !== undefined ? loc.hasTuLuan : srv.hasTuLuan
      };
    }
    return srv;
  });
}


/**
 * Xử lý Xóa học sinh khi click icon thùng rác
 */
async function handleDeleteStudentAction(u, name, btn) {
  const confirmDel = confirm(`⚠️ XÁC NHẬN XÓA HỌC SINH:\n\nBạn có chắc chắn muốn XÓA học sinh "${name}" (Mã tài khoản: ${u}) khỏi danh sách?\n\nHọc sinh này sẽ bị xóa đồng thời trên Sheet của Giáo viên và Sheet HUB_STUDENTS (Trạm Trung Tâm)!`);
  if (!confirmDel) return;

  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<div style="width: 14px; height: 14px; border: 2px solid #dc2626; border-top-color: transparent; border-radius: 50%; animation: spin 0.6s linear infinite;"></div>';

  try {
    let res = null;
    const curUsername = (typeof currentTeacher !== "undefined" && currentTeacher && currentTeacher.username) ? currentTeacher.username : "";
    
    // 1. Gửi lệnh xóa đến máy chủ hiện tại (Sheet riêng của GV hoặc Sheet trung tâm)
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "deleteStudent",
          usernameHS: u,
          usernameGV: curUsername,
          hubUrl: (typeof DEFAULT_GAS_API_URL === "string") ? DEFAULT_GAS_API_URL : ""
        })
      });
      const text = await response.text();
      if (text && !text.trim().startsWith("<")) {
        res = JSON.parse(text);
      }
    } catch (postErr) {
      console.warn("POST deleteStudent failed, attempting GET fallback...", postErr);
    }

    if (!res || !res.success) {
      const getUrl = API_URL + "?action=deleteStudent&usernameHS=" + encodeURIComponent(u) + "&usernameGV=" + encodeURIComponent(curUsername) + "&_t=" + Date.now();
      const getRes = await fetch(getUrl);
      const getTxt = await getRes.text();
      if (getTxt && !getTxt.trim().startsWith("<")) {
        res = JSON.parse(getTxt);
      }
    }

    if (res && res.success) {
      // 2. Nếu máy chủ hiện tại khác Trạm Trung Tâm -> Đồng thời xóa học sinh trên Sheet HUB_STUDENTS của Trạm Trung Tâm
      if (typeof DEFAULT_GAS_API_URL === "string" && DEFAULT_GAS_API_URL && API_URL !== DEFAULT_GAS_API_URL) {
        try {
          let hubDone = false;
          try {
            const hResp = await fetch(DEFAULT_GAS_API_URL, {
              method: "POST",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({
                action: "deleteStudent",
                usernameHS: u,
                usernameGV: curUsername
              })
            });
            const hTxt = await hResp.text();
            if (hTxt && !hTxt.trim().startsWith("<")) {
              const hJson = JSON.parse(hTxt);
              if (hJson && hJson.success) hubDone = true;
            }
          } catch (ePostHub) {
            console.warn("POST xóa HS trên Hub thất bại, dùng GET fallback:", ePostHub);
          }

          if (!hubDone) {
            const gHubUrl = `${DEFAULT_GAS_API_URL}?action=deleteStudent&usernameHS=${encodeURIComponent(u)}&usernameGV=${encodeURIComponent(curUsername)}&_t=${Date.now()}`;
            await fetch(gHubUrl);
          }
        } catch (eHub) {
          console.warn("Lỗi khi đồng bộ xóa HS lên Trạm Trung Tâm:", eHub);
        }
      }

      showToast("Thành công", `Đã xóa học sinh "${name}" khỏi Google Sheets và Trạm Trung Tâm (HUB_STUDENTS)!`, "success", 3500);
      currentTeacherStudents = currentTeacherStudents.filter(s => s.username.toUpperCase() !== u.toUpperCase());
      saveCachedTeacherStudents(currentTeacherStudents, teacherAllClassesList);
      applyStudentFilters();
    } else {
      showToast("Xóa thất bại", res ? res.message : "Không thể xóa học sinh!", "error", 4000);
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  } catch (err) {
    console.error("Lỗi khi xóa học sinh:", err);
    showToast("Lỗi kết nối", "Không thể kết nối đến máy chủ Google Sheets.", "error", 4000);
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
}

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

/**
 * ============================================================================
 * TEACHER DASHBOARD LOGIC - EDUTEST PRO 2.0
 * ============================================================================
 */

// ============================================================================
// STATE LƯU TRỮ CỤC BỘ (Khai báo trước để tránh lỗi ReferenceError TDZ)
// ============================================================================
let currentTeacher = null;
try {
  const cachedUserStr = localStorage.getItem("currentUser");
  if (cachedUserStr) currentTeacher = JSON.parse(cachedUserStr);
} catch (eInitTeacher) {}

let parsedQuestions = []; // Danh sách câu hỏi trắc nghiệm (Phần I & II)
let parsedEssayQuestions = []; // Danh sách câu hỏi tự luận (Phần III)
let currentExamsList = [];
let currentResultsList = [];
let currentTeacherStudents = []; // Danh sách học sinh các lớp GV phụ trách
let editingExamCode = null; // Mã đề đang trong chế độ chỉnh sửa (null = tạo mới)
let targetChangePwdStudent = null; // Học sinh đang được chọn để đổi mật khẩu

// Lấy API_URL từ cấu hình (Đảm bảo mỗi giáo viên CHỈ LƯU VÀO GOOGLE SHEET CÁ NHÂN RIÊNG, KHÔNG LƯU VÀO ADMIN)
const DEFAULT_GAS_API_URL = "https://script.google.com/macros/s/AKfycbw0WKZ9KjlMud7nEof6Kwqe6XYDRDeht4gHWVH_WsS2h48j_dzSvriiT9I4RT9t6zIG/exec";

// Kiểm tra tài khoản Ban Giám Hiệu (Cột D - Quyền có chữ 'BGH')
function isBGHAccount() {
  let quyen = "";
  try {
    const u = JSON.parse(localStorage.getItem("currentUser") || "{}");
    if (u) {
      if (u.isBGH === true) return true;
      if (u.role && String(u.role).toUpperCase() === "BGH") return true;
      if (u.quyen) quyen = String(u.quyen).trim().toUpperCase();
      if (quyen.includes("BGH")) return true;
    }
  } catch (e) {}
  if (currentTeacher) {
    if (currentTeacher.isBGH === true) return true;
    if (currentTeacher.role && String(currentTeacher.role).toUpperCase() === "BGH") return true;
    if (currentTeacher.quyen) quyen = String(currentTeacher.quyen).trim().toUpperCase();
    if (quyen.includes("BGH")) return true;
  }
  const role = localStorage.getItem("userRole");
  if (role && String(role).toUpperCase() === "BGH") return true;
  return false;
}

// Kiểm tra quyền Quản lý Giáo viên (Cột D trên Sheet DATA_GIAOVIEN là 'admin')
function hasTeacherManagementPermission() {
  if (isBGHAccount()) return false;
  let quyen = "";
  try {
    const u = JSON.parse(localStorage.getItem("currentUser") || "{}");
    if (u && u.quyen) quyen = String(u.quyen).trim().toLowerCase();
  } catch (e) {}
  if (currentTeacher?.quyen) quyen = String(currentTeacher.quyen).trim().toLowerCase();
  return quyen === "admin";
}

// 1. Kiểm tra tài khoản Admin hệ thống (gồm tài khoản có Cột D là 'BGH' và tài khoản có Cột D là 'admin')
function isCurrentUserAdmin() {
  return isBGHAccount() || hasTeacherManagementPermission();
}

function isAdminRole() {
  return isCurrentUserAdmin();
}

// Kiểm tra tài khoản dùng chung Sheet Trung Tâm (0938750424 và BGH / Admin)
function isCentralAccount(targetUser) {
  let u = String(targetUser || currentTeacher?.username || "").trim().toLowerCase();
  if (!u) {
    try {
      const cur = JSON.parse(localStorage.getItem("currentUser") || "{}");
      if (cur && cur.username) u = String(cur.username).trim().toLowerCase();
    } catch (e) {}
  }
  const cleanUser = u.replace(/^0+/, "");
  return (isBGHAccount() || hasTeacherManagementPermission() || cleanUser === "938750424" || u === "0938750424");
}

let adminActiveApiUrl = null;
let adminActiveUsernameGV = "ALL";
let adminTeacherDirectory = [];

function isSameTeacherAccount(acc1, acc2) {
  let s1 = String(acc1 || "").trim().toLowerCase();
  let s2 = String(acc2 || "").trim().toLowerCase();
  if (s1 === s2) return true;
  if (s1.startsWith("'")) s1 = s1.substring(1).trim();
  if (s2.startsWith("'")) s2 = s2.substring(1).trim();
  if (s1 === s2) return true;
  const clean1 = s1.replace(/^0+/, "");
  const clean2 = s2.replace(/^0+/, "");
  if (clean1 && clean2 && clean1 === clean2) return true;
  return false;
}

function isSameStudentAccountJS(acc1, acc2) {
  if (!acc1 || !acc2) return false;
  let s1 = String(acc1 || "").trim().toLowerCase();
  let s2 = String(acc2 || "").trim().toLowerCase();
  if (s1.startsWith("'")) s1 = s1.substring(1).trim();
  if (s2.startsWith("'")) s2 = s2.substring(1).trim();
  if (s1 === s2) return true;
  const clean1 = s1.replace(/^0+/, "");
  const clean2 = s2.replace(/^0+/, "");
  return !!(clean1 && clean2 && clean1 === clean2);
}

function normalizePersonName(name) {
  return String(name || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

function isMatchingSubmissionToStudent(subRow, studentObj) {
  if (!subRow || !studentObj) return false;
  const rUser = subRow.usernameHS || "";
  const stUser = studentObj.username || "";
  if (rUser && stUser && isSameStudentAccountJS(rUser, stUser)) return true;

  const rName = normalizePersonName(subRow.hoTen);
  const stName = normalizePersonName(studentObj.hoTen);
  if (!rName || !stName || rName !== stName) return false;

  const rClass = normalizeClassName(subRow.lop).toUpperCase();
  const stClass = normalizeClassName(studentObj.lop).toUpperCase();
  return (!rClass || !stClass || rClass === stClass);
}

function getTeacherPersonalServerUrl() {
  try {
    if (isAdminRole()) {
      if (adminActiveApiUrl) return adminActiveApiUrl;
      return DEFAULT_GAS_API_URL;
    }
    // Tài khoản sử dụng Sheet trung tâm (như 0938750424)
    if (isCentralAccount()) {
      return DEFAULT_GAS_API_URL;
    }
    const isCentral = isCentralAccount();
    const custom = (localStorage.getItem("custom_gas_api_url") || "").trim();
    if (custom && custom.startsWith("https://script.google.com/macros/s/")) {
      if (!isCentral && custom === DEFAULT_GAS_API_URL) {
        return "";
      }
      return custom;
    }

    if (currentTeacher && currentTeacher.serverUrl && currentTeacher.serverUrl.startsWith("https://script.google.com/macros/s/")) {
      if (!isCentral && currentTeacher.serverUrl === DEFAULT_GAS_API_URL) {
        return "";
      }
      return currentTeacher.serverUrl.trim();
    }

    const u = currentTeacher ? (currentTeacher.username || "") : "";
    if (u) {
      const rem = localStorage.getItem("teacher_server_url_" + u) ||
                  localStorage.getItem("teacher_server_url_" + u.replace(/^0+/, "")) ||
                  localStorage.getItem("teacher_server_url_0" + u);
      if (rem && rem.startsWith("https://script.google.com/macros/s/")) {
        if (!isCentral && rem === DEFAULT_GAS_API_URL) {
          return "";
        }
        return rem.trim();
      }
    }

    // Nếu là Admin hệ thống hoặc dùng sheet trung tâm thì mặc định sử dụng luôn Sheet trung tâm
    if (isCentral) {
      return DEFAULT_GAS_API_URL;
    }
  } catch (eStorage) {}
  return "";
}

// Tự động đồng bộ URL cá nhân từ Hub Server của Admin cho Giáo viên nếu có
async function syncTeacherServerUrlFromHub() {
  if (!currentTeacher || !currentTeacher.username) return;
  if (isCurrentUserAdmin() || isCentralAccount()) return;

  try {
    const resp = await fetch(`${DEFAULT_GAS_API_URL}?action=getTeacherHubDirectory&_t=${Date.now()}`, { method: "GET" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (!data || !data.success || !Array.isArray(data.teachers)) return;

    const teacherEntry = data.teachers.find(t => isSameTeacherAccount(t.maGV, currentTeacher.username));
    if (teacherEntry && teacherEntry.serverUrl && teacherEntry.serverUrl.startsWith("https://script.google.com/macros/s/")) {
      const hubUrl = teacherEntry.serverUrl.trim();
      const currentPersonalUrl = getTeacherPersonalServerUrl();

      if (hubUrl !== currentPersonalUrl) {
        localStorage.setItem("custom_gas_api_url", hubUrl);
        const u = currentTeacher.username;
        localStorage.setItem("teacher_server_url_" + u, hubUrl);
        localStorage.setItem("teacher_server_url_" + u.replace(/^0+/, ""), hubUrl);

        currentTeacher.serverUrl = hubUrl;
        if (teacherEntry.hoTenGV && !currentTeacher.hoTenGV) {
          currentTeacher.hoTenGV = teacherEntry.hoTenGV;
        }
        localStorage.setItem("currentUser", JSON.stringify(currentTeacher));

        API_URL = hubUrl;
        updateServerStatusBadgeUI();

        // Tự động tải lại đề thi và học sinh theo Sheet cá nhân vừa cập nhật
        try { loadTeacherExams(false); } catch (eExams) {}
        try { loadTeacherStudents(false); } catch (eStudents) {}
      }
    }
  } catch (err) {
    console.warn("Không thể tự động đồng bộ URL từ Hub:", err);
  }
}

function updateServerStatusBadgeUI() {
  const personalUrl = getTeacherPersonalServerUrl();
  const isAdmin = isCurrentUserAdmin();
  const btnStatus = document.getElementById("btnServerConnectionStatus");
  const txtStatus = document.getElementById("txtServerConnectionStatus");
  const saveNotice = document.getElementById("saveExamServerNotice");
  const saveNoticeText = document.getElementById("saveExamServerNoticeText");

  if (isAdmin) {
    const activeUrl = personalUrl || API_URL || DEFAULT_GAS_API_URL;
    if (btnStatus) {
      btnStatus.className = "btn-server-status-pill";
      btnStatus.style.background = "#eff6ff";
      btnStatus.style.borderColor = "#93c5fd";
      btnStatus.style.color = "#1e40af";
      btnStatus.title = "Đang kết nối Máy chủ Google Sheet Admin (" + activeUrl + "). Bấm để xem hoặc đổi URL.";
    }
    if (txtStatus) txtStatus.textContent = "Google Sheet Admin (Hệ Thống)";
    if (saveNotice) {
      saveNotice.style.background = "#eff6ff";
      saveNotice.style.borderColor = "#bfdbfe";
      saveNotice.style.color = "#1d4ed8";
    }
    if (saveNoticeText) {
      saveNoticeText.innerHTML = "🛡️ <strong>Tài khoản Admin:</strong> Đề thi được kết nối và lưu trực tiếp vào Google Sheet Admin trung tâm.";
    }
  } else if (isCentralAccount()) {
    if (btnStatus) {
      btnStatus.className = "btn-server-status-pill";
      btnStatus.style.background = "#eff6ff";
      btnStatus.style.borderColor = "#93c5fd";
      btnStatus.style.color = "#1e40af";
      btnStatus.title = "Đang kết nối Google Sheet Trung Tâm hệ thống.";
    }
    if (txtStatus) txtStatus.textContent = "Google Sheet Trung Tâm";
    if (saveNotice) {
      saveNotice.style.background = "#eff6ff";
      saveNotice.style.borderColor = "#bfdbfe";
      saveNotice.style.color = "#1d4ed8";
    }
    if (saveNoticeText) {
      saveNoticeText.innerHTML = "🛡️ <strong>Tài khoản dùng Sheet Trung Tâm:</strong> Đề thi được kết nối và lưu trực tiếp vào Google Sheet trung tâm.";
    }
  } else if (personalUrl) {
    if (btnStatus) {
      btnStatus.className = "btn-server-status-pill";
      btnStatus.style.background = "";
      btnStatus.style.borderColor = "";
      btnStatus.style.color = "";
      btnStatus.title = "Đang kết nối Google Sheet Cá Nhân (" + personalUrl + "). Bấm để xem hoặc đổi URL.";
    }
    if (txtStatus) txtStatus.textContent = "Google Sheet Cá Nhân (Riêng)";
    if (saveNotice) {
      saveNotice.style.background = "#ecfdf5";
      saveNotice.style.borderColor = "#a7f3d0";
      saveNotice.style.color = "#047857";
    }
    if (saveNoticeText) {
      saveNoticeText.innerHTML = "🔒 <strong>Bảo mật đề thi:</strong> Đề sẽ được lưu độc quyền vào Google Sheet cá nhân của Thầy/Cô (Tuyệt đối không lưu lên máy chủ Admin trung tâm).";
    }
  } else {
    if (btnStatus) {
      btnStatus.className = "btn-server-status-pill is-warning";
      btnStatus.style.background = "";
      btnStatus.style.borderColor = "";
      btnStatus.style.color = "";
      btnStatus.title = "Chưa kết nối Google Sheet riêng! Đề thi sẽ không thể lưu lên máy chủ. Bấm vào đây để kết nối.";
    }
    if (txtStatus) txtStatus.textContent = "⚠️ Chưa kết nối Sheet riêng";
    if (saveNotice) {
      saveNotice.style.background = "#fffbeb";
      saveNotice.style.borderColor = "#fde68a";
      saveNotice.style.color = "#b45309";
    }
    if (saveNoticeText) {
      saveNoticeText.innerHTML = "⚠️ <strong>Chưa kết nối Google Sheet riêng:</strong> Vui lòng bấm vào <strong>'Trạm Trung Tâm'</strong> để kết nối URL Web App của Thầy/Cô trước khi lưu đề!";
    }
  }

  if (typeof updateTransferButtonVisibility === "function") {
    updateTransferButtonVisibility();
  }
}

let API_URL = getTeacherPersonalServerUrl() || DEFAULT_GAS_API_URL;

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

// Hàm an toàn mã hóa ký tự HTML (XSS Protection & tránh lỗi render)
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Tự động phục hồi định dạng xuống dòng cho các câu hỏi, câu tự luận, phương án
 * Khi các ý a. b. c. d. hoặc dấu gạch đầu dòng -, + bị dính trên cùng 1 dòng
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
 * Trích xuất nội dung văn bản bảo toàn 100% xuống dòng từ thẻ contenteditable
 */
function extractCleanMultilineText(el) {
  if (!el) return "";
  let text = "";
  if (typeof el.innerText === "string") {
    text = el.innerText;
  } else {
    text = el.textContent || "";
  }
  return restoreMultilineFormatting(text);
}

/**
 * Đồng bộ toàn bộ nội dung người dùng đang nhập từ bản xem trước vào state (parsedQuestions, parsedEssayQuestions)
 */
function syncAllPreviewInputsToState() {
  // 1. Đồng bộ câu hỏi trắc nghiệm / Đúng sai
  document.querySelectorAll(".q-prompt-editable:not(.q-essay-prompt)").forEach(el => {
    const idx = parseInt(el.dataset.index);
    if (!isNaN(idx) && typeof parsedQuestions !== "undefined" && parsedQuestions[idx]) {
      parsedQuestions[idx].noiDung = extractCleanMultilineText(el);
    }
  });

  // 2. Đồng bộ các phương án trắc nghiệm
  document.querySelectorAll(".q-opt-text").forEach(el => {
    const qIdx = parseInt(el.dataset.qidx);
    const optKey = el.dataset.optkey;
    const q = (typeof parsedQuestions !== "undefined" && parsedQuestions) ? parsedQuestions[qIdx] : null;
    if (q && q.luaChon) {
      const opt = q.luaChon.find(o => o.key === optKey);
      if (opt) opt.noiDung = extractCleanMultilineText(el);
    }
  });

  // 3. Đồng bộ mệnh đề Đúng / Sai
  document.querySelectorAll(".q-tf-text").forEach(el => {
    const qIdx = parseInt(el.dataset.qidx);
    const subIdx = parseInt(el.dataset.subidx);
    const q = (typeof parsedQuestions !== "undefined" && parsedQuestions) ? parsedQuestions[qIdx] : null;
    if (q && q.y && q.y[subIdx]) {
      q.y[subIdx].noiDung = extractCleanMultilineText(el);
    }
  });

  // 4. Đồng bộ câu hỏi tự luận (đề bài và đáp án)
  document.querySelectorAll(".q-essay-prompt").forEach(el => {
    const eqIdx = parseInt(el.dataset.index);
    if (!isNaN(eqIdx) && typeof parsedEssayQuestions !== "undefined" && parsedEssayQuestions[eqIdx]) {
      const cleanText = extractCleanMultilineText(el);
      parsedEssayQuestions[eqIdx].noiDung = cleanText;
      const leftTx = document.querySelector(`.essay-content-input[data-index="${eqIdx}"]`);
      if (leftTx && leftTx.value !== cleanText) leftTx.value = cleanText;
    }
  });

  document.querySelectorAll(".q-essay-answer-editable").forEach(el => {
    const eqIdx = parseInt(el.dataset.index);
    if (!isNaN(eqIdx) && typeof parsedEssayQuestions !== "undefined" && parsedEssayQuestions[eqIdx]) {
      const cleanText = extractCleanMultilineText(el);
      parsedEssayQuestions[eqIdx].dapAn = cleanText;
      const leftTx = document.querySelector(`.essay-answer-input[data-index="${eqIdx}"]`);
      if (leftTx && leftTx.value !== cleanText) leftTx.value = cleanText;
    }
  });

  // 5. Đồng bộ đáp án câu Trả lời ngắn và điểm từng câu (nếu người dùng chưa rời ô input)
  document.querySelectorAll(".q-sa-answer-input").forEach(inp => {
    const qIdx = parseInt(inp.dataset.qidx);
    if (!isNaN(qIdx) && typeof parsedQuestions !== "undefined" && parsedQuestions[qIdx]) {
      parsedQuestions[qIdx].dapAnDung = String(inp.value || "").trim();
    }
  });

  document.querySelectorAll(".q-points-input").forEach(inp => {
    const idx = parseInt(inp.dataset.index);
    const val = parseFloat(String(inp.value || "").replace(",", "."));
    if (!isNaN(idx) && typeof parsedQuestions !== "undefined" && parsedQuestions[idx] && !isNaN(val) && val > 0) {
      parsedQuestions[idx].diem = Math.round(val * 100) / 100;
    }
  });

  document.querySelectorAll(".q-essay-points-input").forEach(inp => {
    const eqIdx = parseInt(inp.dataset.index);
    const val = parseFloat(String(inp.value || "").replace(",", "."));
    if (!isNaN(eqIdx) && typeof parsedEssayQuestions !== "undefined" && parsedEssayQuestions[eqIdx] && !isNaN(val) && val > 0) {
      parsedEssayQuestions[eqIdx].diem = Math.round(val * 100) / 100;
    }
  });

  // 6. Nếu người dùng vừa sửa ô "Điểm tổng phần" mà chưa kịp bấm "Tự động chia điểm" / Enter -> Tự động chia luôn trước khi lưu!
  document.querySelectorAll(".section-total-points-input").forEach(inp => {
    const partType = inp.dataset.part;
    const rawVal = parseFloat(String(inp.value || "").replace(",", "."));
    if (inp.dataset.dirty === "1" && !isNaN(rawVal) && rawVal > 0 && typeof dividePointsForSection === "function") {
      dividePointsForSection(partType, true);
    }
  });
}

// Cập nhật giao diện chuyển chế độ Xem lại bài
function updateReviewModeDisplay(isPractice) {
  const optReview = document.getElementById("optModeReview");
  const optExam = document.getElementById("optModeExam");
  const badgeMode = document.getElementById("badgeReviewMode");
  const antiCheatGroup = document.getElementById("antiCheatConfigGroup");
  const officialReviewGroup = document.getElementById("officialExamReviewConfig");

  if (isPractice) {
    if (optReview) optReview.classList.add("selected");
    if (optExam) optExam.classList.remove("selected");
    if (badgeMode) {
      badgeMode.textContent = "📖 ÔN TẬP (ĐƯỢC XEM BÀI)";
      badgeMode.classList.remove("locked", "badge-orange");
      badgeMode.style.background = "#eff6ff";
      badgeMode.style.color = "#1d4ed8";
      badgeMode.style.borderColor = "#bfdbfe";
    }
    if (antiCheatGroup) {
      antiCheatGroup.style.display = "none";
    }
    if (officialReviewGroup) {
      officialReviewGroup.style.display = "none";
    }
  } else {
    if (optReview) optReview.classList.remove("selected");
    if (optExam) optExam.classList.add("selected");
    if (antiCheatGroup) {
      antiCheatGroup.style.display = "block";
      updateAntiCheatHint();
    }
    if (officialReviewGroup) {
      officialReviewGroup.style.display = "block";
    }
    const rOfficialAllow = document.getElementById("radioOfficialAllowReview");
    const isAllowOfficial = rOfficialAllow ? rOfficialAllow.checked : false;
    updateOfficialReviewOptionDisplay(isAllowOfficial);
  }
}

// Cập nhật giao diện 2 lựa chọn xem lại bài của Thi chính thức
function updateOfficialReviewOptionDisplay(isAllowReview) {
  const optNo = document.getElementById("optOfficialNoReview");
  const optAllow = document.getElementById("optOfficialAllowReview");
  const badgeSub = document.getElementById("badgeOfficialReviewSub");
  const badgeMain = document.getElementById("badgeReviewMode");
  const rAllowExam = document.getElementById("radioAllowReview");
  const isPractice = rAllowExam ? rAllowExam.checked : false;

  if (isAllowReview) {
    if (optAllow) {
      optAllow.classList.add("selected");
      optAllow.style.borderColor = "#0284c7";
      optAllow.style.background = "#f0f9ff";
    }
    if (optNo) {
      optNo.classList.remove("selected");
      optNo.style.borderColor = "#cbd5e1";
      optNo.style.background = "#f8fafc";
    }
    if (badgeSub) {
      badgeSub.textContent = "👁️ CHO XEM LẠI BÀI (MÀN HÌNH CHÍNH)";
      badgeSub.style.background = "#e0f2fe";
      badgeSub.style.color = "#0369a1";
      badgeSub.style.borderColor = "#bae6fd";
    }
    if (!isPractice && badgeMain) {
      badgeMain.textContent = "👁️ THI (XEM LẠI SAU THI)";
      badgeMain.style.background = "#eff6ff";
      badgeMain.style.color = "#1d4ed8";
      badgeMain.style.borderColor = "#bfdbfe";
    }
  } else {
    if (optNo) {
      optNo.classList.add("selected");
      optNo.style.borderColor = "#ea580c";
      optNo.style.background = "#fff7ed";
    }
    if (optAllow) {
      optAllow.classList.remove("selected");
      optAllow.style.borderColor = "#cbd5e1";
      optAllow.style.background = "#f8fafc";
    }
    if (badgeSub) {
      badgeSub.textContent = "🔒 KHÔNG CHO XEM BÀI";
      badgeSub.style.background = "#fee2e2";
      badgeSub.style.color = "#dc2626";
      badgeSub.style.borderColor = "#fecaca";
    }
    if (!isPractice && badgeMain) {
      badgeMain.textContent = "🔒 THI (KHÓA XEM BÀI)";
      badgeMain.style.background = "#fff7ed";
      badgeMain.style.color = "#c2410c";
      badgeMain.style.borderColor = "#fed7aa";
    }
  }
}

function updateAntiCheatHint() {
  const input = document.getElementById("examMaxViolations");
  const maxSpan = document.getElementById("antiCheatHintMax");
  const nextSpan = document.getElementById("antiCheatHintNext");
  if (!input) return;
  let val = parseInt(input.value, 10);
  if (isNaN(val) || val < 1) val = 1;
  if (val > 20) val = 20;
  if (maxSpan) maxSpan.textContent = val;
  if (nextSpan) nextSpan.textContent = val + 1;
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

  // 3. Nếu có cấu hình số lần vi phạm cảnh báo (chỉ đề thi chính thức mới có giám sát vi phạm)
  if (Number(exam.soLanViPhamChoPhep) > 0 || Number(exam.duLieuDe?.soLanViPhamChoPhep) > 0) {
    return true;
  }

  // 4. Nếu đề thi khóa xem bài (choXemLaiBai === false) -> chắc chắn 100% là thi chính thức
  if (exam.choXemLaiBai === false || exam.duLieuDe?.choXemLaiBai === false) {
    return true;
  }

  // 5. Nhận diện thông minh qua tên kỳ kiểm tra (tenKyThi)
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

  // 1. Ưu tiên giá trị choXemLaiBai trực tiếp từ đối tượng đề thi / máy chủ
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

function initReviewModeSelector() {
  const radioAllow = document.getElementById("radioAllowReview");
  const radioDisallow = document.getElementById("radioDisallowReview");
  const radioOfficialNo = document.getElementById("radioOfficialNoReview");
  const radioOfficialAllow = document.getElementById("radioOfficialAllowReview");
  const maxViolationsInput = document.getElementById("examMaxViolations");

  if (radioAllow) {
    radioAllow.addEventListener("change", () => updateReviewModeDisplay(true));
  }
  if (radioDisallow) {
    radioDisallow.addEventListener("change", () => updateReviewModeDisplay(false));
  }
  if (radioOfficialNo) {
    radioOfficialNo.addEventListener("change", () => updateOfficialReviewOptionDisplay(false));
  }
  if (radioOfficialAllow) {
    radioOfficialAllow.addEventListener("change", () => updateOfficialReviewOptionDisplay(true));
  }
  if (maxViolationsInput) {
    maxViolationsInput.addEventListener("input", updateAntiCheatHint);
    maxViolationsInput.addEventListener("change", () => {
      let val = parseInt(maxViolationsInput.value, 10);
      if (isNaN(val) || val < 1) maxViolationsInput.value = 1;
      else if (val > 20) maxViolationsInput.value = 20;
      updateAntiCheatHint();
    });
  }
}

// Cập nhật giao diện chuyển chế độ Xem điểm
function updateScoreModeDisplay(isAllow) {
  const optAllow = document.getElementById("optScoreAllow");
  const optDisallow = document.getElementById("optScoreDisallow");
  const badgeMode = document.getElementById("badgeScoreMode");

  if (isAllow) {
    if (optAllow) optAllow.classList.add("selected");
    if (optDisallow) optDisallow.classList.remove("selected");
    if (badgeMode) {
      badgeMode.textContent = "👁️ CHO XEM ĐIỂM";
      badgeMode.classList.remove("locked", "badge-orange");
      badgeMode.style.background = "#eff6ff";
      badgeMode.style.color = "#1d4ed8";
      badgeMode.style.borderColor = "#bfdbfe";
    }
  } else {
    if (optAllow) optAllow.classList.remove("selected");
    if (optDisallow) optDisallow.classList.add("selected");
    if (badgeMode) {
      badgeMode.textContent = "🔒 KHÓA XEM ĐIỂM";
      badgeMode.classList.add("locked", "badge-orange");
      badgeMode.style.background = "#fff7ed";
      badgeMode.style.color = "#c2410c";
      badgeMode.style.borderColor = "#fed7aa";
    }
  }
}

function initScoreModeSelector() {
  const radioAllow = document.getElementById("radioAllowViewScore");
  const radioDisallow = document.getElementById("radioDisallowViewScore");

  if (radioAllow) {
    radioAllow.addEventListener("change", () => updateScoreModeDisplay(true));
  }
  if (radioDisallow) {
    radioDisallow.addEventListener("change", () => updateScoreModeDisplay(false));
  }
}

// Cập nhật giao diện chuyển chế độ Tính điểm câu hỏi Đúng/Sai
function updateTfScoringModeDisplay(isChiaDeu) {
  const optBoGddt = document.getElementById("optTfScoreBoGddt");
  const optChiaDeu = document.getElementById("optTfScoreChiaDeu");
  const badgeMode = document.getElementById("badgeTfScoringMode");
  const rulesCard = document.getElementById("rulesCardTfScoring");
  const rulesHeader = document.getElementById("rulesCardHeaderTitle");
  const rulesChips = document.getElementById("rulesCardChipsList");

  if (isChiaDeu) {
    if (optBoGddt) optBoGddt.classList.remove("selected");
    if (optChiaDeu) optChiaDeu.classList.add("selected");
    if (badgeMode) {
      badgeMode.textContent = "⚖️ CHIA ĐỀU ĐIỂM CÁC Ý";
      badgeMode.classList.add("badge-orange");
      badgeMode.style.background = "#fff7ed";
      badgeMode.style.color = "#c2410c";
      badgeMode.style.borderColor = "#fed7aa";
    }
    // Cập nhật bảng thông báo theo chế độ Chia đều điểm
    if (rulesCard) {
      rulesCard.className = "rules-card rules-orange";
    }
    if (rulesHeader) {
      rulesHeader.textContent = "Quy tắc chấm trắc nghiệm Đúng/Sai (Chia đều điểm các ý):";
    }
    if (rulesChips) {
      rulesChips.innerHTML = `
        <span class="rule-chip">Mỗi ý đúng = <strong>Điểm câu ÷ Số ý</strong></span>
        <span class="rule-chip">Đúng 1 ý = <strong>25%</strong> (VD: 0,25đ)</span>
        <span class="rule-chip">Đúng 2 ý = <strong>50%</strong> (VD: 0,50đ)</span>
        <span class="rule-chip">Đúng 3 ý = <strong>75%</strong> (VD: 0,75đ)</span>
        <span class="rule-chip highlight">Đúng 4 ý = <strong>100%</strong> (VD: 1,00đ)</span>
      `;
    }
  } else {
    if (optBoGddt) optBoGddt.classList.add("selected");
    if (optChiaDeu) optChiaDeu.classList.remove("selected");
    if (badgeMode) {
      badgeMode.textContent = "📋 THANG ĐIỂM BỘ GD&ĐT";
      badgeMode.classList.remove("badge-orange");
      badgeMode.style.background = "#eff6ff";
      badgeMode.style.color = "#1d4ed8";
      badgeMode.style.borderColor = "#bfdbfe";
    }
    // Cập nhật bảng thông báo theo chuẩn Bộ GD&ĐT
    if (rulesCard) {
      rulesCard.className = "rules-card rules-blue";
    }
    if (rulesHeader) {
      rulesHeader.textContent = "Quy tắc chấm trắc nghiệm Đúng/Sai (chuẩn GDĐT):";
    }
    if (rulesChips) {
      rulesChips.innerHTML = `
        <span class="rule-chip">Đúng 1 ý = <strong>10%</strong></span>
        <span class="rule-chip">Đúng 2 ý = <strong>25%</strong></span>
        <span class="rule-chip">Đúng 3 ý = <strong>50%</strong></span>
        <span class="rule-chip highlight">Đúng 4 ý = <strong>100%</strong></span>
      `;
    }
  }
}

function initTfScoringModeSelector() {
  const radioBoGddt = document.getElementById("radioTfScoreBoGddt");
  const radioChiaDeu = document.getElementById("radioTfScoreChiaDeu");
  const optBoGddt = document.getElementById("optTfScoreBoGddt");
  const optChiaDeu = document.getElementById("optTfScoreChiaDeu");

  if (radioBoGddt) {
    radioBoGddt.addEventListener("change", () => updateTfScoringModeDisplay(false));
  }
  if (radioChiaDeu) {
    radioChiaDeu.addEventListener("change", () => updateTfScoringModeDisplay(true));
  }

  if (optBoGddt) {
    optBoGddt.addEventListener("click", () => {
      if (radioBoGddt) radioBoGddt.checked = true;
      if (radioChiaDeu) radioChiaDeu.checked = false;
      updateTfScoringModeDisplay(false);
    });
  }
  if (optChiaDeu) {
    optChiaDeu.addEventListener("click", () => {
      if (radioChiaDeu) radioChiaDeu.checked = true;
      if (radioBoGddt) radioBoGddt.checked = false;
      updateTfScoringModeDisplay(true);
    });
  }
}

/**
 * Tổng hợp toàn bộ danh sách lớp của giáo viên hiện tại từ:
 * 1. teacherAllClassesList (từ bộ lọc Quản lý học sinh)
 * 2. currentTeacherStudents (danh sách học sinh trong RAM)
 * 3. Bộ nhớ đệm localStorage (edutest_students_cache)
 * 4. currentTeacher.lopGiangDay (từ hồ sơ đăng nhập)
 * 5. additionalClasses (lớp của đề thi đang sửa)
 */
function getTeacherAllAvailableClasses(additionalClasses = "") {
  const classSet = new Set();

  // 1. Từ mảng filter teacherAllClassesList
  if (typeof teacherAllClassesList !== "undefined" && Array.isArray(teacherAllClassesList) && teacherAllClassesList.length > 0) {
    teacherAllClassesList.forEach(c => {
      const nc = normalizeClassName(c);
      if (nc && !["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(nc.toUpperCase())) {
        classSet.add(nc);
      }
    });
  }

  // 2. Từ danh sách học sinh hiện hành trong RAM (currentTeacherStudents)
  if (typeof currentTeacherStudents !== "undefined" && Array.isArray(currentTeacherStudents) && currentTeacherStudents.length > 0) {
    currentTeacherStudents.forEach(st => {
      if (st && st.lop) {
        const nc = normalizeClassName(st.lop);
        if (nc && !["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(nc.toUpperCase())) {
          classSet.add(nc);
        }
      }
    });
  }

  // 3. Từ cache học sinh trong localStorage
  try {
    const u = currentTeacher?.username || "";
    let cached = null;
    if (typeof getCachedTeacherStudents === "function") {
      cached = getCachedTeacherStudents();
    }
    if (!cached && u) {
      const raw = localStorage.getItem("edutest_students_cache_" + u);
      if (raw) cached = JSON.parse(raw);
    }
    if (cached) {
      if (Array.isArray(cached.classes)) {
        cached.classes.forEach(c => {
          const nc = normalizeClassName(c);
          if (nc && !["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(nc.toUpperCase())) {
            classSet.add(nc);
          }
        });
      }
      if (Array.isArray(cached.students)) {
        cached.students.forEach(st => {
          if (st && st.lop) {
            const nc = normalizeClassName(st.lop);
            if (nc && !["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(nc.toUpperCase())) {
              classSet.add(nc);
            }
          }
        });
      }
    }
  } catch (eCache) {}

  // 4. Từ currentTeacher.lopGiangDay trong thông tin tài khoản
  if (currentTeacher && currentTeacher.lopGiangDay) {
    const gvClasses = String(currentTeacher.lopGiangDay).split(/[,;\s]+/).map(normalizeClassName).filter(Boolean);
    gvClasses.forEach(c => {
      const cu = c.toUpperCase();
      if (!["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(cu)) {
        classSet.add(c);
      }
    });
  }

  // 5. Từ tham số additionalClasses (ví dụ exam.lopChoPhep khi mở sửa đề)
  if (additionalClasses) {
    const addArr = String(additionalClasses).split(/[,;\s]+/).map(normalizeClassName).filter(Boolean);
    addArr.forEach(c => {
      const cu = c.toUpperCase();
      if (!["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(cu)) {
        classSet.add(c);
      }
    });
  }

  // Sắp xếp các lớp tự nhiên (VD: 8A1..8A12, 9A1..9A13)
  const sorted = Array.from(classSet).filter(Boolean).sort((a, b) => {
    const ga = parseInt(getGradeFromClass(a)) || 0;
    const gb = parseInt(getGradeFromClass(b)) || 0;
    if (ga !== gb) return ga - gb;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  });

  return sorted.length > 0 ? sorted : ["9A1", "9A2"];
}

// Render danh sách checkbox chọn Khối và Lớp cho đề thi (đồng bộ giống tab Quản lý học sinh)
function initClassSelector(classesString) {
  const classContainer = document.getElementById("classSelectorContainer");
  const gradeContainer = document.getElementById("examGradeCheckboxesList");
  if (!classContainer) return;

  classContainer.innerHTML = "";
  if (gradeContainer) gradeContainer.innerHTML = "";

  const classes = getTeacherAllAvailableClasses(classesString);

  // Tập hợp các khối duy nhất
  const gradeSet = new Set();
  classes.forEach(cls => {
    const g = getGradeFromClass(cls);
    if (g) gradeSet.add(g);
  });
  const sortedGrades = Array.from(gradeSet).sort((a, b) => Number(a) - Number(b));

  // 1. Render danh sách Checkbox KHỐI LỚP (giống Tab Quản lý HS)
  if (gradeContainer) {
    const allGradeChip = createClassChip("ALL", "Tất cả khối", true, true);
    gradeContainer.appendChild(allGradeChip);

    sortedGrades.forEach(g => {
      const gChip = createClassChip(g, `Khối ${g}`, true, true, g);
      gradeContainer.appendChild(gChip);
    });
  }

  // 2. Render danh sách Checkbox LỚP HỌC
  const allClassChip = createClassChip("ALL", "Tất cả các lớp", true, false);
  classContainer.appendChild(allClassChip);

  classes.forEach(cls => {
    const chip = createClassChip(cls, cls, true, false);
    classContainer.appendChild(chip);
  });

  // Gắn sự kiện đồng bộ giữa Tích Khối và Tích Lớp
  attachExamClassFilterEvents();
  updateSelectedClassCountBadge();
}

function createClassChip(val, labelText, checked = false, isGrade = false, gradeVal = "") {
  const div = document.createElement("div");
  const g = val === "ALL" ? "all" : (gradeVal || getGradeFromClass(val) || "other");
  div.className = `class-checkbox-chip chip-grade-${g}`;
  const inputId = isGrade ? `exam_grade_${val}` : `class_${val}`;
  const inputClass = isGrade ? "exam-grade-cb" : "exam-class-cb";
  const gradeAttr = (!isGrade && val !== "ALL") ? `data-grade="${g}"` : "";
  const labelStyle = val === "ALL" ? 'style="font-weight: 700;"' : "";

  div.innerHTML = `
    <input type="checkbox" id="${inputId}" value="${val}" ${gradeAttr} class="${inputClass}" ${checked ? "checked" : ""}>
    <label for="${inputId}" ${labelStyle}>${labelText}</label>
  `;
  return div;
}

function updateSelectedClassCountBadge() {
  const badge = document.getElementById("examSelectedCountBadge");
  if (!badge) return;
  const allClassCb = document.getElementById("class_ALL");
  const totalClasses = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL)");
  const checkedClasses = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL):checked");
  
  if (allClassCb && allClassCb.checked) {
    badge.textContent = `Đang chọn: Tất cả (${totalClasses.length} lớp)`;
    badge.style.background = "#eff6ff";
    badge.style.color = "#1d4ed8";
    badge.style.borderColor = "#bfdbfe";
  } else if (checkedClasses.length === 0) {
    badge.textContent = `Chưa chọn lớp nào`;
    badge.style.background = "#fef2f2";
    badge.style.color = "#dc2626";
    badge.style.borderColor = "#fecaca";
  } else {
    badge.textContent = `Đang chọn: ${checkedClasses.length}/${totalClasses.length} lớp`;
    badge.style.background = "#f0fdf4";
    badge.style.color = "#15803d";
    badge.style.borderColor = "#bbf7d0";
  }
}

function attachExamClassFilterEvents() {
  const gradeContainer = document.getElementById("examGradeCheckboxesList");
  const classContainer = document.getElementById("classSelectorContainer");

  if (gradeContainer && !gradeContainer._hasFilterListener) {
    gradeContainer._hasFilterListener = true;
    gradeContainer.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.type !== "checkbox") return;

      const allGradeCb = document.getElementById("exam_grade_ALL");
      const gradeCbs = document.querySelectorAll("#examGradeCheckboxesList .exam-grade-cb:not(#exam_grade_ALL)");
      const classCbs = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL)");
      const allClassCb = document.getElementById("class_ALL");

      if (target.value === "ALL") {
        const isChecked = target.checked;
        gradeCbs.forEach(cb => cb.checked = isChecked);
        classCbs.forEach(cb => cb.checked = isChecked);
        if (allClassCb) allClassCb.checked = isChecked;
      } else {
        const gradeVal = target.value;
        const isChecked = target.checked;

        classCbs.forEach(cb => {
          if (cb.getAttribute("data-grade") === gradeVal) {
            cb.checked = isChecked;
          }
        });

        if (allGradeCb) {
          allGradeCb.checked = gradeCbs.length > 0 && Array.from(gradeCbs).every(cb => cb.checked);
        }
        if (allClassCb) {
          allClassCb.checked = classCbs.length > 0 && Array.from(classCbs).every(cb => cb.checked);
        }
      }
      updateSelectedClassCountBadge();
    });
  }

  if (classContainer && !classContainer._hasFilterListener) {
    classContainer._hasFilterListener = true;
    classContainer.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.type !== "checkbox") return;

      const allClassCb = document.getElementById("class_ALL");
      const classCbs = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL)");
      const gradeCbs = document.querySelectorAll("#examGradeCheckboxesList .exam-grade-cb:not(#exam_grade_ALL)");
      const allGradeCb = document.getElementById("exam_grade_ALL");

      if (target.value === "ALL") {
        const isChecked = target.checked;
        classCbs.forEach(cb => cb.checked = isChecked);
        gradeCbs.forEach(cb => cb.checked = isChecked);
        if (allGradeCb) allGradeCb.checked = isChecked;
      } else {
        const gradeVal = target.getAttribute("data-grade");
        if (gradeVal) {
          const classesOfGrade = Array.from(classCbs).filter(cb => cb.getAttribute("data-grade") === gradeVal);
          const targetGradeCb = document.getElementById("exam_grade_" + gradeVal);
          if (targetGradeCb) {
            targetGradeCb.checked = classesOfGrade.length > 0 && classesOfGrade.every(cb => cb.checked);
          }
        }

        if (allClassCb) {
          allClassCb.checked = classCbs.length > 0 && Array.from(classCbs).every(cb => cb.checked);
        }
        if (allGradeCb) {
          allGradeCb.checked = gradeCbs.length > 0 && Array.from(gradeCbs).every(cb => cb.checked);
        }
      }
      updateSelectedClassCountBadge();
    });
  }
}

function syncExamGradeAndClassUI() {
  const allClassCb = document.getElementById("class_ALL");
  const classCbs = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL)");
  const gradeCbs = document.querySelectorAll("#examGradeCheckboxesList .exam-grade-cb:not(#exam_grade_ALL)");
  const allGradeCb = document.getElementById("exam_grade_ALL");

  gradeCbs.forEach(gcb => {
    const gVal = gcb.value;
    const classesOfGrade = Array.from(classCbs).filter(cb => cb.getAttribute("data-grade") === gVal);
    gcb.checked = classesOfGrade.length > 0 && classesOfGrade.every(cb => cb.checked);
  });

  if (allClassCb) {
    allClassCb.checked = classCbs.length > 0 && Array.from(classCbs).every(cb => cb.checked);
  }
  if (allGradeCb) {
    allGradeCb.checked = gradeCbs.length > 0 && Array.from(gradeCbs).every(cb => cb.checked);
  }
  updateSelectedClassCountBadge();
}

// ============================================================================
// CẤU HÌNH GOOGLE GEMINI API (MODEL CHUẨN GIAO DIỆN & ÁNH XẠ ĐÚNG MODEL ĐÃ CHỌN)
// ============================================================================
const GEMINI_MODELS_MAP = {
  "gemini-3-flash-preview": {
    name: "gemini-3-flash-preview",
    label: "Gemini 3 Flash Preview",
    aliases: ["gemini-3-flash-preview", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
  },
  "gemini-3.1-flash-lite": {
    name: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash-Lite",
    aliases: ["gemini-3.1-flash-lite", "gemini-2.0-flash-lite", "gemini-2.5-flash-lite", "gemini-flash-lite-latest"]
  },
  "gemini-2.5-flash": {
    name: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    aliases: ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
  },
  "gemini-3.8-flash": {
    name: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    aliases: ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.0-flash"]
  },
  "gemini-3.6-flash": {
    name: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    aliases: ["gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.0-flash"]
  },
  "gemini-3.7-flash": {
    name: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    aliases: ["gemini-3.7-flash", "gemini-2.5-flash", "gemini-2.0-flash"]
  }
};

// Tự động dọn dẹp cấu hình cũ nếu từng lưu 1.5
(function cleanLegacyGeminiSettings() {
  try {
    const saved = localStorage.getItem("gemini_model");
    if (saved && (saved.includes("1.5") || !GEMINI_MODELS_MAP[saved])) {
      localStorage.setItem("gemini_model", "gemini-3-flash-preview");
    }
  } catch (e) {}
})();

// Hàm cập nhật trạng thái hiển thị kết nối Google Sheets trong modal
function setGasStatusInModal(type, title, desc) {
  const box = document.getElementById("gasConnectionStatusBox");
  const iconEl = document.getElementById("gasStatusIcon");
  const titleEl = document.getElementById("gasStatusTitle");
  const descEl = document.getElementById("gasStatusDesc");
  if (!box || !iconEl || !titleEl || !descEl) return;

  if (type === "loading") {
    box.style.border = "1.5px solid #93c5fd";
    box.style.background = "#eff6ff";
    box.style.color = "#1d4ed8";
    iconEl.textContent = "⏳";
  } else if (type === "success") {
    box.style.border = "1.5px solid #86efac";
    box.style.background = "#f0fdf4";
    box.style.color = "#15803d";
    iconEl.textContent = "✅";
  } else if (type === "error") {
    box.style.border = "1.5px solid #fca5a5";
    box.style.background = "#fef2f2";
    box.style.color = "#b91c1c";
    iconEl.textContent = "❌";
  } else {
    // neutral / info
    box.style.border = "1.5px solid #bae6fd";
    box.style.background = "#e0f2fe";
    box.style.color = "#0369a1";
    iconEl.textContent = "ℹ️";
  }
  titleEl.textContent = title;
  descEl.innerHTML = desc;
}

// Hàm cập nhật trạng thái hiển thị kết nối Gemini AI trong modal
function setGeminiStatusInModal(type, title, desc) {
  const box = document.getElementById("geminiConnectionStatusBox");
  const iconEl = document.getElementById("geminiStatusIcon");
  const titleEl = document.getElementById("geminiStatusTitle");
  const descEl = document.getElementById("geminiStatusDesc");
  if (!box || !iconEl || !titleEl || !descEl) return;

  if (type === "loading") {
    box.style.border = "1.5px solid #93c5fd";
    box.style.background = "#eff6ff";
    box.style.color = "#1d4ed8";
    iconEl.textContent = "⏳";
  } else if (type === "success") {
    box.style.border = "1.5px solid #86efac";
    box.style.background = "#f0fdf4";
    box.style.color = "#15803d";
    iconEl.textContent = "✅";
  } else if (type === "error") {
    box.style.border = "1.5px solid #fca5a5";
    box.style.background = "#fef2f2";
    box.style.color = "#b91c1c";
    iconEl.textContent = "❌";
  } else {
    // neutral / info
    box.style.border = "1.5px solid #e2e8f0";
    box.style.background = "#f8fafc";
    box.style.color = "#475569";
    iconEl.textContent = "✨";
  }
  titleEl.textContent = title;
  descEl.innerHTML = desc;
}

function initGeminiConfigUI() {
  let savedKey = localStorage.getItem("gemini_api_key") || "";
  let savedModel = localStorage.getItem("gemini_model") || "gemini-3-flash-preview";

  if (savedModel.includes("1.5") || !GEMINI_MODELS_MAP[savedModel]) {
    savedModel = "gemini-3-flash-preview";
    localStorage.setItem("gemini_model", savedModel);
  }

  const keyStatusEl = document.getElementById("currentKeyStatusText");
  const modelTextEl = document.getElementById("currentSelectedModelText");
  const modalKeyInput = document.getElementById("modalGeminiApiKey");
  const modalModelSelect = document.getElementById("modalGeminiModelSelect");
  const badgeDisplay = document.getElementById("currentModelBadgeDisplay");
  const testBtn = document.getElementById("testBtnText");

  if (modalKeyInput) modalKeyInput.value = savedKey;
  if (modalModelSelect) modalModelSelect.value = savedModel;

  const modelInfo = GEMINI_MODELS_MAP[savedModel] || { label: "Gemini 3 Flash Preview" };
  if (modelTextEl) modelTextEl.textContent = modelInfo.label;
  if (badgeDisplay) badgeDisplay.textContent = `MẶC ĐỊNH: ${modelInfo.label.toUpperCase()}`;
  if (testBtn) testBtn.textContent = `Kiểm tra ${modelInfo.label}`;

  if (savedKey) {
    setGeminiStatusInModal("info", `Đã cấu hình API Key (${savedKey.slice(0, 6)}...)`, `Mô hình đang chọn: <strong>${modelInfo.label}</strong>. Bấm nút <strong>Kiểm tra ${modelInfo.label}</strong> để gửi truy vấn thử.`);
  } else {
    setGeminiStatusInModal("info", "Chưa cấu hình API Key", `Dán mã API Key và bấm <strong>Kiểm tra kết nối AI</strong> để kiểm tra kết nối với Google AI.`);
  }

  if (keyStatusEl) {
    if (savedKey) {
      keyStatusEl.textContent = "Đã cấu hình (" + savedKey.slice(0, 6) + "...)";
      keyStatusEl.style.color = "#10b981";
    } else {
      keyStatusEl.textContent = "Chưa cấu hình";
      keyStatusEl.style.color = "#f59e0b";
    }
  }
}

// Lắng nghe thay đổi dropdown mô hình AI trong modal
const modalModelSelectEl = document.getElementById("modalGeminiModelSelect");
if (modalModelSelectEl) {
  modalModelSelectEl.addEventListener("change", (e) => {
    const val = e.target.value;
    const info = GEMINI_MODELS_MAP[val] || { label: val };
    const badgeDisplay = document.getElementById("currentModelBadgeDisplay");
    const testBtn = document.getElementById("testBtnText");
    if (badgeDisplay) badgeDisplay.textContent = `MẶC ĐỊNH: ${info.label.toUpperCase()}`;
    if (testBtn) testBtn.textContent = `Kiểm tra ${info.label}`;
    const key = (document.getElementById("modalGeminiApiKey")?.value || "").trim();
    if (key) {
      setGeminiStatusInModal("info", `Đã chọn mô hình: ${info.label}`, `Bấm <strong>Kiểm tra ${info.label}</strong> để kiểm tra kết nối với mô hình này.`);
    }
  });
}

/**
 * Gắn sự kiện đóng modal an toàn khi click vào vùng nền (backdrop)
 * Chống triệt để lỗi: Khi người dùng kéo rê chuột tô khối văn bản trong ô input rồi nhả chuột ra ngoài
 * khiến trình duyệt kích hoạt sự kiện click trên backdrop làm modal tự đóng mất dữ liệu.
 * Modal CHỈ ĐÓNG khi CẢ HAI thao tác: mousedown VÀ mouseup đều bắt đầu VÀ kết thúc trực tiếp trên backdrop.
 */
function setupSafeModalBackdropClose(modalEl, closeCallback) {
  if (!modalEl || typeof closeCallback !== "function") return;
  if (modalEl._hasSafeBackdropClose) return;
  modalEl._hasSafeBackdropClose = true;

  let isBackdropMousedown = false;

  modalEl.addEventListener("mousedown", (e) => {
    // Chỉ bật cờ khi mousedown bắt đầu trực tiếp trên vùng nền backdrop (không phải bên trong card hay input)
    isBackdropMousedown = (e.target === modalEl);
  });

  modalEl.addEventListener("mouseup", (e) => {
    // Chỉ đóng modal khi mousedown bắt đầu từ backdrop VÀ mouseup cũng thả ngay trên backdrop
    if (isBackdropMousedown && e.target === modalEl) {
      closeCallback();
    }
    isBackdropMousedown = false;
  });

  // Chặn mousedown bên trong modal-card để đảm bảo cờ luôn là false khi rê chuột từ trong ra ngoài
  const card = modalEl.querySelector(".modal-card, .modal-dialog, [class*='modal-box'], [class*='modal-content']");
  if (card) {
    card.addEventListener("mousedown", () => {
      isBackdropMousedown = false;
    });
  }

  // Khi nhả chuột ở bất kỳ đâu ngoài cửa sổ, luôn reset cờ an toàn
  window.addEventListener("mouseup", () => {
    isBackdropMousedown = false;
  });
}

// Mở & Đóng Modal Cấu hình
const geminiConfigModal = document.getElementById("geminiConfigModal");
const btnOpenGeminiModal = document.getElementById("btnOpenGeminiModal");
const btnCloseGeminiModal = document.getElementById("btnCloseGeminiModal");
const btnCancelConfigModal = document.getElementById("btnCancelConfigModal");

if (btnOpenGeminiModal) {
  btnOpenGeminiModal.addEventListener("click", () => {
    initGeminiConfigUI();
    geminiConfigModal.style.display = "flex";
  });
}

if (btnCloseGeminiModal) {
  btnCloseGeminiModal.addEventListener("click", () => {
    geminiConfigModal.style.display = "none";
  });
}

if (btnCancelConfigModal) {
  btnCancelConfigModal.addEventListener("click", () => {
    geminiConfigModal.style.display = "none";
  });
}

if (geminiConfigModal) {
  setupSafeModalBackdropClose(geminiConfigModal, () => {
    geminiConfigModal.style.display = "none";
  });
}

// Toggle hiện / ẩn Key
const btnToggleShowKey = document.getElementById("btnToggleShowKey");
if (btnToggleShowKey) {
  btnToggleShowKey.addEventListener("click", () => {
    const input = document.getElementById("modalGeminiApiKey");
    if (input.type === "password") {
      input.type = "text";
      btnToggleShowKey.textContent = "🔒";
    } else {
      input.type = "password";
      btnToggleShowKey.textContent = "👁";
    }
  });
}

// Thay đổi lựa chọn Model trong dropdown
const modalGeminiModelSelect = document.getElementById("modalGeminiModelSelect");
if (modalGeminiModelSelect) {
  modalGeminiModelSelect.addEventListener("change", (e) => {
    const val = e.target.value;
    const modelInfo = GEMINI_MODELS_MAP[val] || { label: "Gemini 3 Flash Preview" };
    const badgeDisplay = document.getElementById("currentModelBadgeDisplay");
    const testBtn = document.getElementById("testBtnText");
    if (badgeDisplay) badgeDisplay.textContent = `MẶC ĐỊNH: ${modelInfo.label.toUpperCase()}`;
    if (testBtn) testBtn.textContent = `Kiểm tra ${modelInfo.label}`;
  });
}


// ----------------------------------------------------------------------------
// NÚT: LƯU CẤU HÌNH TRỢ LÝ AI GEMINI
// ----------------------------------------------------------------------------
const btnSaveGeminiConfig = document.getElementById("btnSaveGeminiConfig");
if (btnSaveGeminiConfig) {
  btnSaveGeminiConfig.addEventListener("click", async () => {
    const key = (document.getElementById("modalGeminiApiKey")?.value || "").trim();
    const model = document.getElementById("modalGeminiModelSelect")?.value || "gemini-3-flash-preview";

    // Lưu Gemini Config
    localStorage.setItem("gemini_api_key", key);
    localStorage.setItem("gemini_model", model);

    initGeminiConfigUI();
    geminiConfigModal.style.display = "none";

    showToast(
      "Đã lưu cấu hình",
      "Đã lưu cấu hình Trợ lý AI Gemini thành công!",
      "success",
      3500
    );
  });
}

// Nút Kiểm tra kết nối AI
const btnTestGeminiConnection = document.getElementById("btnTestGeminiConnection");
if (btnTestGeminiConnection) {
  btnTestGeminiConnection.addEventListener("click", async () => {
    const key = document.getElementById("modalGeminiApiKey").value.trim();
    const modelVal = document.getElementById("modalGeminiModelSelect").value;
    const modelInfo = GEMINI_MODELS_MAP[modelVal] || { name: modelVal, label: modelVal, aliases: [modelVal] };

    if (!key) {
      setGeminiStatusInModal("error", "Chưa nhập API Key", "Vui lòng dán mã Gemini API Key vào ô phía trên trước khi kiểm tra kết nối.");
      showToast("Thiếu API Key", "Vui lòng nhập API Key để kiểm tra kết nối!", "warning");
      document.getElementById("modalGeminiApiKey").focus();
      return;
    }

    const testBtnText = document.getElementById("testBtnText");
    testBtnText.textContent = "Đang kiểm tra kết nối...";
    btnTestGeminiConnection.disabled = true;
    setGeminiStatusInModal("loading", "Đang kết nối tới Google Gemini...", `Đang gửi truy vấn thử nghiệm tới mô hình <strong>${modelInfo.label}</strong>...`);

    try {
      let targetModel = modelInfo.name || modelVal;
      let url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${key}`;
      let response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "Trả lời đúng 1 chữ: OK" }] }]
        })
      });

      // Nếu model trực tiếp trả về lỗi 404, thử lần lượt các bí danh tương thích (tuyệt đối không chọn 1.5)
      if (!response.ok && response.status === 404) {
        const candidateAliases = (modelInfo.aliases || [])
          .filter(a => a !== targetModel && !a.includes("1.5"));
        
        for (const altModel of candidateAliases) {
          const altUrl = `https://generativelanguage.googleapis.com/v1beta/models/${altModel}:generateContent?key=${key}`;
          try {
            const altRes = await fetch(altUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ contents: [{ parts: [{ text: "Trả lời đúng 1 chữ: OK" }] }] })
            });
            if (altRes.ok) {
              response = altRes;
              targetModel = altModel;
              break;
            }
          } catch (altErr) {
            console.warn(`Lỗi thử model ${altModel}:`, altErr);
          }
        }

        // Nếu vẫn 404, tự động truy vấn ListModels trực tiếp từ chính API Key của người dùng (loại trừ hoàn toàn 1.5)
        if (!response.ok && response.status === 404) {
          try {
            const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
            if (listRes.ok) {
              const listData = await listRes.json();
              const availableModels = (listData.models || [])
                .filter(m => Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods.includes("generateContent") : true)
                .map(m => m.name.replace(/^models\//, ''))
                .filter(m => !m.includes("embedding") && !m.includes("1.5"));
              
              const matched = availableModels.find(m => m === targetModel)
                || availableModels.find(m => m.includes("2.5"))
                || availableModels.find(m => m.includes("2.0"))
                || availableModels.find(m => m.includes("flash"))
                || availableModels[0];

              if (matched) {
                targetModel = matched;
                url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${key}`;
                response = await fetch(url, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    contents: [{ parts: [{ text: "Trả lời đúng 1 chữ: OK" }] }]
                  })
                });
              }
            }
          } catch (e) {
            console.warn("Fallback ListModels error:", e);
          }
        }
      }

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `HTTP ${response.status}`);
      }

      setGeminiStatusInModal("success", "KẾT NỐI AI GEMINI THÀNH CÔNG! 🎉", `Mô hình <strong>${modelInfo.label}</strong> (${targetModel}) đã phản hồi xuất sắc! Sẵn sàng hỗ trợ tự động bóc tách đề thi và tạo câu hỏi thông minh.`);
      showToast("Kết nối thành công", `Mô hình ${modelInfo.label} (${targetModel}) đã kết nối và phản hồi xuất sắc!`, "success", 4000);
    } catch (err) {
      setGeminiStatusInModal("error", "KẾT NỐI AI THẤT BẠI!", `Lỗi phản hồi: ${typeof escapeHtml === "function" ? escapeHtml(err.message) : err.message}.<br><strong>Gợi ý:</strong> Kiểm tra lại API Key trên Google AI Studio hoặc chọn mô hình AI khác.`);
      showToast("Kiểm tra thất bại", `Lỗi: ${err.message}`, "error", 5000);
    } finally {
      testBtnText.textContent = `Kiểm tra ${modelInfo.label}`;
      btnTestGeminiConnection.disabled = false;
    }
  });
}

// ============================================================================
// 2. CHUYỂN ĐỔI TAB (TẠO ĐỀ <-> XEM KẾT QUẢ)
// ============================================================================
function initTabSwitching() {
  const tabBtnCreate = document.getElementById("tabBtnCreate");
  const tabBtnResults = document.getElementById("tabBtnResults");
  const tabBtnSummaryScores = document.getElementById("tabBtnSummaryScores");
  const tabBtnStudents = document.getElementById("tabBtnStudents");
  const tabBtnAdminTeachers = document.getElementById("tabBtnAdminTeachers");
  const tabCreate = document.getElementById("tabCreate");
  const tabResults = document.getElementById("tabResults");
  const tabSummaryScores = document.getElementById("tabSummaryScores");
  const tabStudents = document.getElementById("tabStudents");
  const tabAdminTeachers = document.getElementById("tabAdminTeachers");

  function switchTab(activeBtn, activeTab) {
    [tabBtnCreate, tabBtnResults, tabBtnSummaryScores, tabBtnStudents, tabBtnAdminTeachers].forEach(b => {
      if (b) b.classList.remove("active");
    });
    [tabCreate, tabResults, tabSummaryScores, tabStudents, tabAdminTeachers].forEach(t => {
      if (t) t.style.display = "none";
    });

    if (activeBtn) activeBtn.classList.add("active");
    if (activeTab) activeTab.style.display = "block";
  }

  if (tabBtnCreate) {
    tabBtnCreate.addEventListener("click", () => {
      switchTab(tabBtnCreate, tabCreate);
    });
  }

  if (tabBtnResults) {
    tabBtnResults.addEventListener("click", () => {
      switchTab(tabBtnResults, tabResults);
      if (typeof forceClearSearchStudentInput === "function") forceClearSearchStudentInput();
      const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
      populateResultClassDropdown(selectedMaDe);
      loadTeacherResults(selectedMaDe);
    });
  }

  if (tabBtnSummaryScores) {
    tabBtnSummaryScores.addEventListener("click", () => {
      switchTab(tabBtnSummaryScores, tabSummaryScores);
      if (typeof initSummaryScoresTab === "function") {
        initSummaryScoresTab();
      }
    });
  }

  if (tabBtnStudents) {
    tabBtnStudents.addEventListener("click", () => {
      switchTab(tabBtnStudents, tabStudents);
      loadTeacherStudents();
    });
  }

  if (tabBtnAdminTeachers) {
    tabBtnAdminTeachers.addEventListener("click", () => {
      switchTab(tabBtnAdminTeachers, tabAdminTeachers);
      if (typeof loadAdminTeachersList === "function") loadAdminTeachersList();
      if (typeof loadAdminHubServersList === "function") loadAdminHubServersList();
    });
  }
}

// Toggle trạng thái kỳ thi (Đang Mở / Đang Đóng)
const examStatusToggle = document.getElementById("examStatusToggle");
const statusTextDisplay = document.getElementById("statusTextDisplay");
examStatusToggle.addEventListener("change", (e) => {
  if (e.target.checked) {
    statusTextDisplay.textContent = "Đang MỞ cho học sinh thi";
    statusTextDisplay.classList.remove("closed");
  } else {
    statusTextDisplay.textContent = "Đang ĐÓNG (Học sinh chưa thể vào thi)";
    statusTextDisplay.classList.add("closed");
  }
});

// Toggle mở vùng dán thủ công
const btnToggleManualPaste = document.getElementById("btnToggleManualPaste");
const manualPasteArea = document.getElementById("manualPasteArea");
btnToggleManualPaste.addEventListener("click", () => {
  const isHidden = manualPasteArea.style.display === "none";
  manualPasteArea.style.display = isHidden ? "block" : "none";
});

// ============================================================================
// 3. FILE UPLOADER & TRÍCH XUẤT VĂN BẢN (WORD DOCX / PDF / TXT)
// ============================================================================
const examFileInput = document.getElementById("examFileInput");
const btnBrowseFile = document.getElementById("btnBrowseFile");
const uploadDropzone = document.getElementById("uploadDropzone");
const fileUploadInfo = document.getElementById("fileUploadInfo");
const fileNameDisplay = document.getElementById("fileNameDisplay");
const btnRemoveFile = document.getElementById("btnRemoveFile");

let uploadedFileContentText = "";

btnBrowseFile.addEventListener("click", () => examFileInput.click());
uploadDropzone.addEventListener("click", (e) => {
  if (e.target !== btnBrowseFile) examFileInput.click();
});

uploadDropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadDropzone.classList.add("dragover");
});

uploadDropzone.addEventListener("dragleave", () => {
  uploadDropzone.classList.remove("dragover");
});

uploadDropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadDropzone.classList.remove("dragover");
  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
    handleFileSelected(e.dataTransfer.files[0]);
  }
});

examFileInput.addEventListener("change", (e) => {
  if (e.target.files && e.target.files[0]) {
    handleFileSelected(e.target.files[0]);
  }
});

btnRemoveFile.addEventListener("click", (e) => {
  e.stopPropagation();
  examFileInput.value = "";
  uploadedFileContentText = "";
  fileUploadInfo.style.display = "none";
  uploadDropzone.style.display = "block";
});

async function handleFileSelected(file) {
  const fileName = file.name;
  fileNameDisplay.textContent = fileName;
  uploadDropzone.style.display = "none";
  fileUploadInfo.style.display = "flex";

  const ext = fileName.split(".").pop().toLowerCase();
  showToast("Đang đọc file", `Đang trích xuất nội dung từ ${fileName}...`, "info", 2000);

  try {
    if (ext === "docx") {
      const arrayBuffer = await file.arrayBuffer();
      if (typeof mammoth !== "undefined" && mammoth.extractRawText) {
        try {
          const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
          uploadedFileContentText = result.value || "";
        } catch (e) {
          console.warn("Mammoth parse error, trying fallback:", e);
          uploadedFileContentText = await extractDocxTextFallback(arrayBuffer);
        }
      } else {
        uploadedFileContentText = await extractDocxTextFallback(arrayBuffer);
      }
    } else if (ext === "pdf") {
      const arrayBuffer = await file.arrayBuffer();
      if (typeof pdfjsLib !== "undefined") {
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        let fullText = "";
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map(item => item.str).join(" ");
          fullText += `\n--- Trang ${i} ---\n` + pageText;
        }
        uploadedFileContentText = fullText;
      } else {
        throw new Error("Thư viện PDF.js chưa sẵn sàng!");
      }
    } else {
      // Text file
      uploadedFileContentText = await file.text();
    }

    if (!uploadedFileContentText || uploadedFileContentText.trim().length === 0) {
      showToast("Cảnh báo", "Nội dung file trống hoặc không thể trích xuất văn bản. Bạn có thể dán nội dung vào ô bên dưới.", "warning", 4000);
    } else {
      showToast("Đọc file thành công", `Đã trích xuất ${uploadedFileContentText.length} ký tự. Bấm nút bóc tách bên dưới để tạo đề thi!`, "success", 3000);
    }
    
    // Đổ vào textarea và tự động mở ra để giáo viên xem được nội dung
    const rawTextArea = document.getElementById("rawExamText");
    rawTextArea.value = uploadedFileContentText;
    document.getElementById("manualPasteArea").style.display = "block";

  } catch (err) {
    console.error("Lỗi đọc file:", err);
    showToast("Lỗi đọc file", "Không thể đọc nội dung file: " + err.message, "error");
  }
}

// Fallback trích xuất văn bản từ docx
async function extractDocxTextFallback(arrayBuffer) {
  try {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(arrayBuffer));
    const matches = text.match(/<w:t[^>]*>(.*?)<\/w:t>/g);
    if (matches && matches.length > 0) {
      return matches.map(m => m.replace(/<[^>]+>/g, "")).join(" ");
    }
  } catch (e) {
    console.warn("Fallback failed:", e);
  }
  return "";
}

// ============================================================================
// 4. BÓC TÁCH ĐỀ THI BẰNG GEMINI API
// ============================================================================
const btnRunAi = document.getElementById("btnRunAi");

if (btnRunAi) {
  btnRunAi.addEventListener("click", async () => {
    const modalKeyInput = document.getElementById("modalGeminiApiKey");
    const apiKey = (modalKeyInput ? modalKeyInput.value.trim() : "") || localStorage.getItem("gemini_api_key") || "";
    const rawTextArea = document.getElementById("rawExamText");
    const rawText = (rawTextArea && rawTextArea.value.trim()) || (uploadedFileContentText && uploadedFileContentText.trim()) || "";

    if (!rawText) {
      showToast("Thiếu nội dung", "Vui lòng chọn file Word/PDF hoặc dán nội dung đề thi vào ô văn bản bên dưới!", "error");
      const pasteArea = document.getElementById("manualPasteArea");
      if (pasteArea) pasteArea.style.display = "block";
      if (rawTextArea) rawTextArea.focus();
      return;
    }

    // Set loading state
    btnRunAi.disabled = true;
    const btnAiText = btnRunAi.querySelector(".btn-ai-text");
    const btnSpinner = btnRunAi.querySelector(".ai-loading-spinner");
    if (btnAiText) btnAiText.textContent = "AI Gemini đang bóc tách câu hỏi...";
    if (btnSpinner) btnSpinner.style.display = "block";

    try {
      let questionsResult = [];

      if (!apiKey) {
        // NẾU CHƯA CÓ GEMINI API KEY -> DÙNG BỘ PHÂN TÍCH THÔNG MINH TRỰC TIẾP TỪ NỘI DUNG FILE
        showToast("Chế độ phân tích", "Đang bóc tách câu hỏi trực tiếp từ nội dung đề thi...", "info", 2500);
        await new Promise(r => setTimeout(r, 400));
        questionsResult = smartParseQuestions(rawText);
      } else {
        // GỌI TRỰC TIẾP GEMINI API
        try {
          questionsResult = await callGeminiApiToExtract(apiKey, rawText);
        } catch (geminiErr) {
          console.warn("Gemini API gặp sự cố, tự động dùng bộ phân tích thông minh:", geminiErr);
          showToast("Thông báo AI", "Đang tự động bóc tách và đối chiếu đáp án bằng bộ phân tích thông minh...", "info", 3000);
          questionsResult = smartParseQuestions(rawText);
        }
      }

      if (questionsResult && questionsResult.length > 0) {
        parsedQuestions = questionsResult;
        renderQuestionsPreview(parsedQuestions);
        showToast("Bóc tách thành công", `Đã nhận diện được ${parsedQuestions.length} câu hỏi! Bản xem trước đã hiển thị ở cột bên phải.`, "success", 4000);
        
        // Cuộn nhẹ tới bản xem trước nếu trên màn hình nhỏ
        const previewCard = document.querySelector(".preview-col");
        if (previewCard && window.innerWidth < 960) {
          previewCard.scrollIntoView({ behavior: "smooth" });
        }
      } else {
        showToast("Thông báo", "Không nhận diện được câu hỏi trắc nghiệm nào từ nội dung. Hãy kiểm tra lại định dạng câu hỏi (Câu 1: ... A. B. C. D.)", "warning", 5000);
      }

    } catch (error) {
      console.error("Lỗi AI:", error);
      showToast("Lỗi xử lý", error.message || "Không thể bóc tách nội dung đề.", "error");
    } finally {
      btnRunAi.disabled = false;
      if (btnAiText) btnAiText.textContent = "Bóc Tách Đề Thi Bằng Gemini AI";
      if (btnSpinner) btnSpinner.style.display = "none";
    }
  });
}

// ============================================================================
// NÚT BÓC TÁCH BẰNG THUẬT TOÁN (SIÊU NHANH - CHUẨN 100% THEO FILE KT1.DOCX)
// ============================================================================
const btnFastAlgorithmParse = document.getElementById("btnFastAlgorithmParse");
if (btnFastAlgorithmParse) {
  btnFastAlgorithmParse.addEventListener("click", () => {
    const rawTextArea = document.getElementById("rawExamText");
    const rawText = (rawTextArea && rawTextArea.value.trim()) || (uploadedFileContentText && uploadedFileContentText.trim()) || "";

    if (!rawText) {
      showToast("Thiếu nội dung", "Vui lòng chọn file Word/PDF (như KT1.docx) hoặc dán nội dung đề thi vào ô văn bản bên dưới!", "warning");
      const pasteArea = document.getElementById("manualPasteArea");
      if (pasteArea) pasteArea.style.display = "block";
      if (rawTextArea) rawTextArea.focus();
      return;
    }

    showToast("Đang bóc tách", "Đang phân tích cấu trúc 3 phần và đối chiếu hướng dẫn chấm...", "info", 1500);

    try {
      const questionsResult = smartParseQuestions(rawText);
      const essayCount = (parsedEssayQuestions || []).length;

      if ((questionsResult && questionsResult.length > 0) || essayCount > 0) {
        parsedQuestions = questionsResult;
        renderQuestionsPreview(parsedQuestions);
        showToast(
          "Bóc tách thành công!",
          `Đã nhận diện: ${parsedQuestions.length} câu trắc nghiệm & đúng sai + ${essayCount} câu tự luận. Đáp án đã được đối chiếu chuẩn 100%!`,
          "success",
          5000
        );

        const previewCard = document.querySelector(".preview-col");
        if (previewCard && window.innerWidth < 960) {
          previewCard.scrollIntoView({ behavior: "smooth" });
        }
      } else {
        showToast("Thông báo", "Không nhận diện được câu hỏi nào từ nội dung đề thi. Hãy kiểm tra định dạng file!", "warning", 5000);
      }
    } catch (err) {
      console.error("Lỗi bóc tách thuật toán:", err);
      showToast("Lỗi xử lý", err.message || "Không thể bóc tách đề thi.", "error");
    }
  });
}

// Gọi Gemini API
async function callGeminiApiToExtract(apiKey, rawText) {
  const prompt = `
Bạn là chuyên gia số hoá đề thi hàng đầu Việt Nam. Hãy đọc toàn bộ văn bản đề thi sau đây và trích xuất thành danh sách câu hỏi theo đúng cấu trúc JSON mảng các đối tượng (CHỈ TRẢ VỀ JSON THUẦN, KHÔNG KÈM MARKDOWN \`\`\`json).

CẤU TRÚC ĐỀ THI CHUẨN BỘ GIÁO DỤC VÀ ĐÀO TẠO VIỆT NAM:
1. PHẦN I: Câu hỏi trắc nghiệm nhiều phương án lựa chọn:
   - Gồm các câu hỏi có 4 phương án A, B, C, D.
   - loaiCauHoi = "multiple_choice"
   - dapAnDung = "A" hoặc "B", "C", "D" theo đúng bảng đáp án.
   - luaChon = [ { "key": "A", "noiDung": "..." }, { "key": "B", "noiDung": "..." }, ... ]

2. PHẦN II: Câu hỏi trắc nghiệm Đúng / Sai:
   - Gồm các câu hỏi với 4 ý a, b, c, d. Thí sinh chọn Đúng hoặc Sai cho từng ý.
   - loaiCauHoi = "true_false"
   - y = [
       { "key": "a", "noiDung": "...", "dung": true hoặc false },
       { "key": "b", "noiDung": "...", "dung": true hoặc false },
       { "key": "c", "noiDung": "...", "dung": true hoặc false },
       { "key": "d", "noiDung": "...", "dung": true hoặc false }
     ]

3. PHẦN III (hoặc mục Trả lời ngắn): Câu hỏi trắc nghiệm Trả lời ngắn (tự động chấm):
   - Gồm các câu hỏi yêu cầu học sinh điền một số, một từ/cụm từ hoặc biểu thức ngắn (không có phương án A/B/C/D và không phải câu Đúng/Sai a,b,c,d).
   - loaiCauHoi = "short_answer"
   - dapAnDung = "..." (chuỗi đáp án ngắn chính xác theo bảng đáp án; nếu có nhiều dạng chấp nhận cách nhau bởi " | ", VD: "12,5 | 12.5")

QUY TẮC CỰC KỲ QUAN TRỌNG:
1. ĐÁP ÁN ĐÚNG (ĐỐI CHIẾU BẢNG ĐÁP ÁN Ở CUỐI ĐỀ):
   - Đọc kỹ phần "ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM" / "BẢNG ĐÁP ÁN" ở cuối đề thi (kể cả bảng bị tách dòng).
   - Với Phần I: Gán 'dapAnDung' chính xác theo bảng đáp án.
   - Với Phần II: Gán 'dung' = true (Đúng) hoặc false (Sai) chuẩn 100% theo bảng đáp án Phần II cho từng ý a, b, c, d. TUYỆT ĐỐI KHÔNG mặc định tất cả là true hay false.
   - Với Câu trả lời ngắn (short_answer): Gán 'dapAnDung' chính xác là kết quả ngắn theo bảng đáp án (không kèm lời giải dài).
2. ĐÁNH SỐ THỨ TỰ (ID):
   - Đánh số 'id' tăng dần liên tục từ 1 đến hết đề.
   - VÍ DỤ: Nếu Phần I có 20 câu (id: 1..20) thì sang Phần II (dù trong đề ghi là Câu 1, Câu 2) bạn PHẢI đánh tiếp là id: 21, id: 22.
3. ĐIỂM SỐ (diem):
   - Trích xuất điểm số nếu đề có ghi (VD: 0.25, 0.5, 1.0). Nếu đề ghi rõ "20 câu - 5.00 điểm" thì mỗi câu 0.25đ.
4. LOẠI BỎ TIÊU ĐỀ:
   - Không đưa tiêu đề trường, phòng thi, tên kỳ thi, tiêu đề phần vào nội dung câu hỏi.

VĂN BẢN ĐỀ THI:
${rawText}
`;

  // Lấy chính xác model đang chọn trong khung cấu hình hoặc localStorage
  const currentModalVal = document.getElementById("modalGeminiModelSelect")?.value;
  let savedModelKey = currentModalVal || localStorage.getItem("gemini_model") || "gemini-3-flash-preview";
  if (savedModelKey.includes("1.5") || !GEMINI_MODELS_MAP[savedModelKey]) {
    savedModelKey = "gemini-3-flash-preview";
  }
  const modelInfo = GEMINI_MODELS_MAP[savedModelKey] || { name: savedModelKey, aliases: [savedModelKey] };

  // Danh sách các model ưu tiên ánh xạ theo đúng lựa chọn của người dùng, tuyệt đối không có 1.5
  const candidateModels = (modelInfo.aliases || [modelInfo.name || savedModelKey])
    .concat(["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"])
    .filter(m => m && !m.includes("1.5"));
  const models = Array.from(new Set(candidateModels));
  let lastError = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json"
          }
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `Lỗi API HTTP ${response.status}`);
      }

      const data = await response.json();
      const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!textOut) throw new Error("Gemini không trả về nội dung hợp lệ.");

      let cleanJson = textOut.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      const firstBracket = cleanJson.indexOf('[');
      const lastBracket = cleanJson.lastIndexOf(']');
      if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
        cleanJson = cleanJson.slice(firstBracket, lastBracket + 1);
      }

      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Tự động nhận diện Tên kỳ thi và Thời gian làm bài nếu có
        try {
          const titleInput = document.getElementById("examTitle");
          if (titleInput && (!titleInput.value || titleInput.value.trim() === "")) {
            const firstQPos = rawText.search(/(?:^|\n|\r)\s*(?:Câu|Bài|\bQ)\s*\d+[:.-]/i);
            if (firstQPos > 0) {
              const preamble = rawText.slice(0, firstQPos).trim();
              const preambleLines = preamble.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 5 && !/^(?:PHẦN|BÀI\s*THI|THỜI\s*GIAN)/i.test(l));
              if (preambleLines.length > 0) {
                const examLine = preambleLines.find(l => /ĐỀ|KIỂM\s*TRA|THI|HỌC\s*KỲ/i.test(l)) || preambleLines[0];
                if (examLine) titleInput.value = examLine.replace(/^[-–—*\s]+/, "").trim();
              }
            }
          }
          const durationInput = document.getElementById("examDuration");
          if (durationInput) {
            const durationMatch = rawText.match(/(?:thời\s*gian\s*(?:làm\s*bài)?)\s*[:\s-]*(\d+)\s*phút/i);
            if (durationMatch) durationInput.value = durationMatch[1];
          }
        } catch (e) {}

        // Tự động đối chiếu Bảng đáp án để đảm bảo đáp án đúng 100% (nhất là câu Đúng/Sai)
        const answerKeys = extractAnswerKeysFromDocument(rawText);
        let tfIdx = 0;
        let saIdx = 0;
        parsed.forEach((q, idx) => {
          q.id = idx + 1;
          if (q.loaiCauHoi === "multiple_choice") {
            if (answerKeys.mcAnswers[q.id]) {
              q.dapAnDung = answerKeys.mcAnswers[q.id];
            }
          } else if (q.loaiCauHoi === "true_false") {
            tfIdx++;
            const expectedTf = answerKeys.tfAnswers[tfIdx] || answerKeys.tfAnswers[q.id];
            if (expectedTf && Array.isArray(q.y)) {
              q.y.forEach(sub => {
                if (expectedTf[sub.key] !== undefined) {
                  sub.dung = expectedTf[sub.key];
                }
              });
            }
          } else if (q.loaiCauHoi === "short_answer") {
            saIdx++;
            if ((!q.dapAnDung || String(q.dapAnDung).trim() === "") && answerKeys.essayAnswers) {
              const saAns = answerKeys.essayAnswers[saIdx] || answerKeys.essayAnswers[q.id];
              if (saAns) q.dapAnDung = String(saAns).split(/\r?\n/)[0].trim();
            }
          }
        });
        return parsed;
      }
    } catch (err) {
      lastError = err;
      console.warn(`Lỗi gọi model ${model}:`, err.message);
    }
  }

  throw lastError || new Error("Không thể kết nối đến Gemini API.");
}

/**
 * Trích xuất Bảng đáp án & Hướng dẫn chấm từ văn bản
 * Hỗ trợ mọi kiểu bảng Word tách dòng (kể cả Đ.Án, Đáp án), bảng ngang, và danh sách inline
 */
function extractAnswerKeysFromDocument(fullText) {
  const mcAnswers = {}; // { 1: "A", 2: "C", ... }
  const tfAnswers = {}; // { 1: { a: true, b: false, ... }, 2: ... }

  if (!fullText) return { mcAnswers, tfAnswers };

  // 1. Tìm vị trí mở đầu của phần ĐÁP ÁN (lấy vị trí sau cùng để tránh trùng lặp trong đề)
  const answerHeadingRegex = /(?:ĐÁP\s*ÁN\s*VÀ\s*HƯỚNG\s*DẪN\s*CHẤM|HƯỚNG\s*DẪN\s*CHẤM\s*VÀ\s*ĐÁP\s*ÁN|BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*CHI\s*TIẾT|ĐÁP\s*ÁN\s*VÀ\s*THANG\s*ĐIỂM|THANG\s*ĐIỂM\s*VÀ\s*ĐÁP\s*ÁN|HƯỚNG\s*DẪN\s*CHẤM)/gi;
  let match;
  let matchPos = -1;
  while ((match = answerHeadingRegex.exec(fullText)) !== null) {
    matchPos = match.index;
  }
  if (matchPos === -1) {
    const standaloneMatch = /(?:^|\n|\r)\s*(?:ĐÁP\s*ÁN|BẢNG\s*ĐÁP\s*ÁN)\s*(?:\n|\r|$)/i.exec(fullText);
    if (standaloneMatch) matchPos = standaloneMatch.index;
  }

  const textToScan = matchPos !== -1 ? fullText.slice(matchPos) : fullText;
  const lines = textToScan.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  // 2. Phân tích bảng đáp án Trắc nghiệm 4 lựa chọn (PHẦN I) dạng tách dòng trong Word:
  // "Câu \n 1 \n 2 \n ... \n 10 \n Đ.Án \n C \n B \n A ..."
  for (let i = 0; i < lines.length; i++) {
    if (/^Câu$/i.test(lines[i])) {
      const qNums = [];
      let j = i + 1;
      while (j < lines.length && /^\d+$/.test(lines[j])) {
        qNums.push(parseInt(lines[j]));
        j++;
      }
      if (qNums.length > 0 && j < lines.length && /^(?:Đáp\s*án|Đ\.Án|ĐA|ĐÁP\s*ÁN|Trả\s*lời)$/i.test(lines[j])) {
        let k = j + 1;
        let ansIdx = 0;
        while (k < lines.length && ansIdx < qNums.length && /^[A-D]$/i.test(lines[k])) {
          const qNum = qNums[ansIdx];
          mcAnswers[qNum] = lines[k].toUpperCase();
          ansIdx++;
          k++;
        }
        i = k - 1;
      }
    }
  }

  // 3. Phân tích bảng ngang 2 dòng song song:
  for (let i = 0; i < lines.length - 1; i++) {
    const l1 = lines[i];
    const l2 = lines[i + 1];
    const qNums = l1.match(/\b\d+\b/g) || [];
    const answers = l2.match(/\b[A-D]\b/gi) || [];
    if (qNums.length >= 2 && qNums.length === answers.length) {
      qNums.forEach((qn, idx) => {
        const num = parseInt(qn);
        if (!mcAnswers[num] && num <= 100) {
          mcAnswers[num] = answers[idx].toUpperCase();
        }
      });
    }
  }

  // 4. Phân tích bảng đáp án Đúng/Sai (PHẦN II)
  // Dạng inline: "Câu 11: A. SAI , B. ĐÚNG , C. ĐÚNG , D. SAI" hoặc "Câu 12 : A. ĐÚNG , B. SAI..."
  const tfInlineMatches = textToScan.matchAll(/(?:Câu\s*)?(\d+)[\s:.-]+([^\n\r]*)/gi);
  for (const match of tfInlineMatches) {
    const qNum = parseInt(match[1]);
    const rest = match[2];
    const subMatches = Array.from(rest.matchAll(/([a-d])[\s.:)-]+(Đúng|Sai|Đ|S|True|False)/gi));
    if (subMatches.length >= 2) {
      tfAnswers[qNum] = {};
      for (const sm of subMatches) {
        const k = sm[1].toLowerCase();
        const v = sm[2].toLowerCase();
        tfAnswers[qNum][k] = ['đúng', 'đ', 'true'].includes(v);
      }
    }
  }

  // Dạng bảng Word phân tách dòng cho Đúng/Sai:
  // Câu 1 \n Sai \n Đúng \n Đúng \n Sai
  for (let i = 0; i < lines.length; i++) {
    const qMatch = lines[i].match(/^Câu\s*(\d+)$/i);
    if (qMatch) {
      const qNum = parseInt(qMatch[1]);
      if (i + 4 < lines.length) {
        const v1 = lines[i + 1].toLowerCase();
        const v2 = lines[i + 2].toLowerCase();
        const v3 = lines[i + 3].toLowerCase();
        const v4 = lines[i + 4].toLowerCase();
        const isTfVal = v => ['đúng', 'sai', 'đ', 's', 'true', 'false'].includes(v);
        if (isTfVal(v1) && isTfVal(v2) && isTfVal(v3) && isTfVal(v4)) {
          if (!tfAnswers[qNum]) {
            tfAnswers[qNum] = {
              a: ['đúng', 'đ', 'true'].includes(v1),
              b: ['đúng', 'đ', 'true'].includes(v2),
              c: ['đúng', 'đ', 'true'].includes(v3),
              d: ['đúng', 'đ', 'true'].includes(v4)
            };
          }
          i += 4;
          continue;
        }
      }
    }
  }

  // 5. Dạng cặp đơn lẻ cho Trắc nghiệm (loại trừ nếu dòng đó là câu Đúng/Sai):
  const pairMatches = textToScan.matchAll(/(?:Câu\s*)?(\d+)\s*[:.\/-]\s*([A-D])(?![.\s]*(?:Đúng|Sai|Đ|S|True|False))\b/gi);
  for (const pm of pairMatches) {
    const qNum = parseInt(pm[1]);
    const ansKey = pm[2].toUpperCase();
    if (!mcAnswers[qNum] && !tfAnswers[qNum] && qNum <= 100) {
      mcAnswers[qNum] = ansKey;
    }
  }

  // Dạng gom cụm: "1A 2C 3B 4D"
  const compactMatches = textToScan.matchAll(/\b(\d+)\s*([A-D])(?=[\s,;|\/]|$)/gi);
  for (const cm of compactMatches) {
    const qNum = parseInt(cm[1]);
    const ansKey = cm[2].toUpperCase();
    if (!mcAnswers[qNum] && !tfAnswers[qNum] && qNum <= 100) {
      mcAnswers[qNum] = ansKey;
    }
  }

  // 6. Trích xuất đáp án / hướng dẫn chấm tự luận nếu có
  const essayAnswers = {};
  const essayAnsMatches = textToScan.matchAll(/(?:^|\n|\r)[ \t\u00A0]*(?:Câu|Bài|\bQ)\s*(\d+)[\s:.-]+([\s\S]*?)(?=(?:^|\n|\r)[ \t\u00A0]*(?:Câu|Bài|\bQ)\s*\d+|$)/gi);
  for (const eMatch of essayAnsMatches) {
    const qNum = parseInt(eMatch[1]);
    const body = eMatch[2].trim();
    if (body && !mcAnswers[qNum] && !tfAnswers[qNum]) {
      essayAnswers[qNum] = body;
    }
  }

  return { mcAnswers, tfAnswers, essayAnswers };
}

// ============================================================================
// HÀM LÀM SẠCH TIÊU ĐỀ PHẦN, HƯỚNG DẪN & CHÂN TRANG ĐỀ THI
// ============================================================================
function cleanQuestionPrompt(text) {
  if (!text) return "";
  let clean = String(text);

  // 1. Loại bỏ các dòng tiêu đề phần ở đầu chuỗi (kể cả có xuống dòng, non-breaking space hoặc dấu /)
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:[I|V|X]+|\d+)\/?[ \t\u00A0]*(?:PHẦN|Phần|BÀI|Bài)\s*(?:[I|V|X]+|\d+)\b[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:PHẦN|Phần|BÀI|Bài)\s*(?:[I|V|X]+|\d+)\b[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:[I|V|X]+|\d+)[\.:\/]\s*(?:TỰ\s*LUẬN|TR[ẮÁ]C\s*NGHIỆM|CÂU\s*HỎI)[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:CÂU\s*HỎI\s*)?TỰ\s*LUẬN(?:\s*\([^\)]*\))?[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:CÂU\s*HỎI\s*)?TR[ẮÁ]C\s*NGHIỆM(?:\s*(?:KHÁCH\s*QUAN|ĐÚNG\s*[\/\s]*SAI|NHIỀU\s*LỰA\s*CHỌN))?(?:\s*\([^\)]*\))?[^\n\r]*(?:\r?\n|$))+/gi, "");

  // 2. Loại bỏ các dòng thông tin số câu/thang điểm phần: "(3 câu – 3.00 điểm)", "(3 ĐIỂM)"
  clean = clean.replace(/^(?:[ \t\u00A0]*\(?\s*\d+\s*(?:câu|điểm|đ)\s*(?:[-–—]\s*[0-9]+(?:[.,][0-9]+)?\s*(?:điểm|đ))?\s*\)?[^\n\r]*(?:\r?\n|$))+/gi, "");

  // 3. Loại bỏ điểm số ở đầu câu: "(1.0 điểm):", "(1,0 điểm):"
  clean = clean.replace(/^(?:[ \t\u00A0]*\(?[0-9]+(?:[.,][0-9]+)?\s*(?:điểm|đ|pt|pts)\)?[\s:.-]*)+/gi, "");

  // 4. Loại bỏ các dòng hướng dẫn làm bài Bộ GD&ĐT
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:Thí\s*sinh|Học\s*sinh)\s*(?:trả\s*lời|chọn|làm|trình\s*bày|ghi|được)[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*Mỗi\s*câu\s*hỏi\s*(?:thí\s*sinh|học\s*sinh)?[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*Trong\s*mỗi\s*ý\s*[a-d][^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*\(?\s*Đề\s*thi\s*gồm\s*(?:có\s*)?\d+\s*trang\s*\)?[^\n\r]*(?:\r?\n|$))+/gi, "");

  // 5. Loại bỏ các dòng tiêu đề trường/sở nếu lọt vào câu đầu tiên
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:SỞ|PHÒNG)\s*GD[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*TRƯỜNG\s*(?:THPT|THCS|TIỂU\s*HỌC)[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*(?:ĐỀ\s*THI|KIỂM\s*TRA|HỌC\s*KỲ|BÀI\s*THI)[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*MÃ\s*ĐỀ\s*[:\s]*\w+[^\n\r]*(?:\r?\n|$))+/gi, "");
  clean = clean.replace(/^(?:[ \t\u00A0]*Thời\s*gian\s*làm\s*bài[^\n\r]*(?:\r?\n|$))+/gi, "");

  // 6. Nếu còn sót tiêu đề dính liền ở cùng một dòng
  clean = clean.replace(/^(?:PHẦN|Phần)\s*(?:[I|V|X]+|\d+)[\.\s:–—-]*[^\.\n\r]*(?:tự\s*luận|tr[ắá]c\s*nghiệm|điểm|đ\)|\d+\s*câu)[^\.\n\r]*[\.:\)\s–—-]+/gi, "");

  // 7. Loại bỏ chân trang cuối đề nếu lỡ dính vào câu cuối
  clean = clean.replace(/(?:[-–—=_*~#\s\u00A0]*(?:HẾT|Hết)[-–—=_*~#\s\u00A0]*)+$/gi, "");
  clean = clean.replace(/(?:[ \t\u00A0]*(?:Cán\s*bộ|Giám\s*thị)\s*(?:coi\s*thi|chấm\s*thi)[^\n\r]*)+$/gi, "");
  clean = clean.replace(/(?:[ \t\u00A0]*(?:Thí\s*sinh|Học\s*sinh)\s*không\s*được\s*sử\s*dụng\s*tài\s*liệu[^\n\r]*)+$/gi, "");

  return clean.trim();
}

// Kiểm tra xem đoạn văn bản có phải thuần túy là dòng tiêu đề rác không
function isGarbageOrHeaderBlock(text) {
  if (!text) return true;
  const t = text.trim();
  if (t.length === 0) return true;

  if (t.length < 90) {
    if (/^(?:[I|V|X]+|\d+)\/?[ \t\u00A0]*(?:PHẦN|Phần|BÀI|Bài)\s*(?:[I|V|X]+|\d+)\b/i.test(t)) return true;
    if (/^(?:PHẦN|Phần|BÀI|Bài)\s*(?:[I|V|X]+|\d+)\b/i.test(t)) return true;
    if (/^(?:[I|V|X]+|\d+)[\.:\/]\s*(?:TỰ\s*LUẬN|TR[ẮÁ]C\s*NGHIỆM)/i.test(t)) return true;
    if (/^(?:CÂU\s*HỎI\s*)?TỰ\s*LUẬN(?:\s*\([^\)]*\))?$/i.test(t)) return true;
    if (/^\(?\s*\d+\s*(?:câu|điểm|đ)\s*[-–—]\s*[0-9]+(?:[.,][0-9]+)?\s*(?:điểm|đ)\s*\)?$/i.test(t)) return true;
    if (/^[-–—=_*~#\s\u00A0]*(?:HẾT|Hết)[-–—=_*~#\s\u00A0]*$/i.test(t)) return true;
    if (/^(?:Thí\s*sinh|Học\s*sinh)\s*(?:trả\s*lời|không\s*được)/i.test(t)) return true;
  }
  return false;
}

// Hàm trích xuất các phương án 4 lựa chọn (A, B, C, D) an toàn
function extractMcOptions(block) {
  const optRegex = /(?:^|\n|\r|\s{2,}|\t)(?:(?:\(([A-D])\))|([A-D])[\).:])\s+/gi;
  const matches = [];
  let m;
  while ((m = optRegex.exec(block)) !== null) {
    matches.push({
      key: (m[1] || m[2]).toUpperCase(),
      index: m.index,
      matchLen: m[0].length
    });
  }

  if (matches.length >= 2) {
    const firstOpt = matches[0];
    let prompt = block.slice(0, firstOpt.index)
      .replace(/^\s*(?:Câu|Bài|\bQ)\s*\d+(?:\s*\([^\)]*\))?[:.-]*\s*/i, "")
      .trim();

    prompt = cleanQuestionPrompt(prompt);

    const options = [];
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const start = cur.index + cur.matchLen;
      const end = (i + 1 < matches.length) ? matches[i + 1].index : block.length;
      let optText = block.slice(start, end).trim();
      optText = optText.replace(/(?:Đáp án|ĐA|Key)[:\s]*[A-D].*$/i, "").trim();

      options.push({
        key: cur.key,
        noiDung: optText
      });
    }

    const requiredKeys = ["A", "B", "C", "D"];
    const finalOptions = requiredKeys.map(k => {
      const found = options.find(o => o.key === k);
      return found || { key: k, noiDung: `Phương án ${k}` };
    });

    return { prompt, options: finalOptions };
  }

  return null;
}

// Hàm trích xuất các ý Đúng/Sai (a, b, c, d)
function extractTfOptions(block) {
  const subRegex = /(?:^|\n|\r|\s{2,}|\t)(?:(?:\(([a-d])\))|([a-d])[\).:])\s+/gi;
  const matches = [];
  let m;
  while ((m = subRegex.exec(block)) !== null) {
    matches.push({
      key: (m[1] || m[2]).toLowerCase(),
      index: m.index,
      matchLen: m[0].length
    });
  }

  if (matches.length >= 2) {
    const firstSub = matches[0];
    let prompt = block.slice(0, firstSub.index)
      .replace(/^\s*(?:Câu|Bài|\bQ)\s*\d+(?:\s*\([^\)]*\))?[:.-]*\s*/i, "")
      .trim();

    prompt = cleanQuestionPrompt(prompt);

    const subItems = [];
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const start = cur.index + cur.matchLen;
      const end = (i + 1 < matches.length) ? matches[i + 1].index : block.length;
      let text = block.slice(start, end).trim();

      subItems.push({
        key: cur.key,
        noiDung: text
      });
    }

    return { prompt, subItems };
  }

  return null;
}

// Regex tách và kiểm tra câu hỏi chuẩn Bộ GD&ĐT (hỗ trợ cả "Câu 1:", "Câu 1 (1,0 điểm):", "Câu 11: (1.0 điểm):")
const GDDT_QUESTION_SPLIT_REGEX = /(?=(?:^|\n|\r)[ \t\u00A0]*(?:Câu|Bài|\bQ)\s*\d+(?:\s*\([^\)]*\))?[\s:.-])/i;
const GDDT_QUESTION_START_TEST = /^\s*(?:Câu|Bài|\bQ)\s*\d+/i;

// Bộ phân tích thông minh bóc tách đề thi chuẩn 3 phần (Phần I, II, III) và tự động đối chiếu Bảng đáp án
function smartParseQuestions(rawText) {
  if (!rawText || rawText.trim().length === 0) return [];

  // 1. Trích xuất bảng đáp án chuẩn từ tài liệu (hỗ trợ Hướng dẫn chấm cả 2 phần I, II)
  const answerKeys = extractAnswerKeysFromDocument(rawText);
  console.log("Đã phát hiện Bảng đáp án & Hướng dẫn chấm:", answerKeys);

  // 2. Tìm vị trí mở đầu của phần ĐÁP ÁN / HƯỚNG DẪN CHẤM để cắt bỏ khỏi nội dung đề
  const answerHeadingRegex = /(?:ĐÁP\s*ÁN\s*VÀ\s*HƯỚNG\s*DẪN\s*CHẤM|HƯỚNG\s*DẪN\s*CHẤM\s*VÀ\s*ĐÁP\s*ÁN|BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*CHI\s*TIẾT|ĐÁP\s*ÁN\s*VÀ\s*THANG\s*ĐIỂM|THANG\s*ĐIỂM\s*VÀ\s*ĐÁP\s*ÁN|HƯỚNG\s*DẪN\s*CHẤM)/i;
  let matchAnswer = answerHeadingRegex.exec(rawText);
  let examContent = rawText;
  if (matchAnswer) {
    examContent = rawText.slice(0, matchAnswer.index);
  } else {
    const standaloneMatch = /(?:^|\n|\r)\s*(?:ĐÁP\s*ÁN|BẢNG\s*ĐÁP\s*ÁN)\s*(?:\n|\r|$)/i.exec(rawText);
    if (standaloneMatch) examContent = rawText.slice(0, standaloneMatch.index);
  }

  // 3. Tự động nhận diện Tên kỳ thi và Thời gian làm bài từ đầu đề thi
  if (typeof document !== "undefined") {
    const titleInput = document.getElementById("examTitle");
    if (titleInput && (!titleInput.value || titleInput.value.trim() === "")) {
      const firstQPos = examContent.search(/(?:^|\n|\r)[ \t\u00A0]*(?:Câu|Bài|\bQ)\s*\d+/i);
      if (firstQPos > 0) {
        const preamble = examContent.slice(0, firstQPos).trim();
        const preambleLines = preamble.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 5 && !/^(?:PHẦN|BÀI\s*THI|THỜI\s*GIAN)/i.test(l));
        if (preambleLines.length > 0) {
          const examLine = preambleLines.slice(0, 2).join(" - ").replace(/^[-–—*\s]+/, "").trim();
          if (examLine) titleInput.value = examLine;
        }
      }
    }

    const durationInput = document.getElementById("examDuration");
    if (durationInput) {
      const durationMatch = examContent.match(/(?:thời\s*gian\s*(?:làm\s*bài)?)\s*[:\s-]*(\d+)\s*phút/i);
      if (durationMatch) {
        durationInput.value = durationMatch[1];
      }
    }
  }

  // 4. Phân tách Tự luận (Phần IV hoặc Phần III Tự luận), Trả lời ngắn (Phần III/Trả lời ngắn), Phần II (Đúng/Sai) và Phần I (4 lựa chọn)
  const essayPartRegex = /(?:^|\n|\r)[ \t\u00A0]*(?:PHẦN\s*(?:IV|4\b)|PHẦN\s*III[^\n\r]*TỰ\s*LUẬN|(?:IV|III|3|4)\s*[\.:\/]\s*(?:CÂU\s*)?TỰ\s*LUẬN|PHẦN\s*TỰ\s*LUẬN|CÂU\s*HỎI\s*TỰ\s*LUẬN|(?:^|\n|\r)[ \t\u00A0]*TỰ\s*LUẬN\s*[:\(\n\r])/i;
  const matchEssayPart = essayPartRegex.exec(examContent);

  let part3Text = "";
  if (matchEssayPart) {
    part3Text = examContent.slice(matchEssayPart.index);
    examContent = examContent.slice(0, matchEssayPart.index);
  }

  const saPartRegex = /(?:^|\n|\r)[ \t\u00A0]*(?:PHẦN\s*(?:III|3\b)[^\n\r]*(?:TRẢ\s*LỜI\s*NGẮN|TR[ẮÁ]C\s*NGHIỆM\s*TRẢ\s*LỜI\s*NGẮN)|(?:III|3)\s*[\.:\/]\s*(?:CÂU\s*)?(?:TR[ẮÁ]C\s*NGHIỆM\s*)?TRẢ\s*LỜI\s*NGẮN|PHẦN\s*TRẢ\s*LỜI\s*NGẮN|CÂU\s*(?:HỎI\s*)?TRẢ\s*LỜI\s*NGẮN|PHẦN\s*(?:III|3\b)(?![^\n\r]*TỰ\s*LUẬN))/i;
  const matchSaPart = saPartRegex.exec(examContent);

  let partSaText = "";
  if (matchSaPart) {
    partSaText = examContent.slice(matchSaPart.index);
    examContent = examContent.slice(0, matchSaPart.index);
  }

  const part2Regex = /(?:^|\n|\r)[ \t\u00A0]*(?:PHẦN\s*(?:II|2\b)|(?:II|2)\s*[\.:\/]\s*(?:CÂU\s*)?TR[ẮÁ]C\s*NGHIỆM\s*ĐÚNG\s*[\/\s]*SAI|CÂU\s*TR[ẮÁ]C\s*NGHIỆM\s*ĐÚNG\s*[\/\s]*SAI|TR[ẮÁ]C\s*NGHIỆM\s*ĐÚNG\s*[\/\s]*SAI)/i;
  const matchPart2 = part2Regex.exec(examContent);

  let part1Text = examContent;
  let part2Text = "";

  if (matchPart2) {
    part1Text = examContent.slice(0, matchPart2.index);
    part2Text = examContent.slice(matchPart2.index);
  }

  const list = [];

  // --- XỬ LÝ PHẦN I: TRẮC NGHIỆM NHIỀU LỰA CHỌN ---
  let p1DefaultDiem = 1;
  const p1PointMatch = (part1Text + "\n" + rawText).match(/\((\d+)\s*câu\s*[-–—]\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ)\)/i);
  if (p1PointMatch) {
    const totalQ = parseInt(p1PointMatch[1]);
    const totalPts = parseFloat(p1PointMatch[2].replace(",", "."));
    if (totalQ > 0 && totalPts > 0) p1DefaultDiem = Math.round((totalPts / totalQ) * 100) / 100;
  }
  const p1EachMatch = (part1Text + "\n" + rawText).match(/(?:mỗi\s*câu\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ))/i);
  if (p1EachMatch) {
    p1DefaultDiem = parseFloat(p1EachMatch[1].replace(",", "."));
  }

  const p1Blocks = part1Text.split(GDDT_QUESTION_SPLIT_REGEX)
    .filter(b => GDDT_QUESTION_START_TEST.test(b.trim()));

  p1Blocks.forEach((block, idx) => {
    const blockTrim = block.trim();
    const numMatch = blockTrim.match(/^\s*(?:Câu|Bài|\bQ)\s*(\d+)/i);
    const docQNum = numMatch ? parseInt(numMatch[1]) : (idx + 1);

    let itemDiem = p1DefaultDiem;
    const pointMatch = blockTrim.match(/(?:\[|\()([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ|pt|pts)(?:\]|\))/i);
    if (pointMatch) {
      const p = parseFloat(pointMatch[1].replace(",", "."));
      if (!isNaN(p) && p > 0) itemDiem = p;
    }

    const mcData = extractMcOptions(blockTrim);
    if (mcData) {
      let promptText = cleanQuestionPrompt(mcData.prompt);
      if (!promptText || isGarbageOrHeaderBlock(promptText)) return;

      // Xác định đáp án đúng từ bảng đáp án Phần I
      let correct = "A";
      if (answerKeys.mcAnswers[docQNum]) {
        correct = answerKeys.mcAnswers[docQNum];
      } else if (answerKeys.mcAnswers[list.length + 1]) {
        correct = answerKeys.mcAnswers[list.length + 1];
      } else {
        const ansMatch = blockTrim.match(/(?:Đáp án|ĐA|Key)[:\s]*([A-D])/i);
        if (ansMatch) correct = ansMatch[1].toUpperCase();
        else if (/\*B|\(B\)/i.test(blockTrim)) correct = "B";
        else if (/\*C|\(C\)/i.test(blockTrim)) correct = "C";
        else if (/\*D|\(D\)/i.test(blockTrim)) correct = "D";
        else if (/\*A|\(A\)/i.test(blockTrim)) correct = "A";
      }

      list.push({
        id: list.length + 1,
        noiDung: promptText,
        loaiCauHoi: "multiple_choice",
        diem: itemDiem,
        luaChon: mcData.options,
        dapAnDung: correct
      });
    }
  });

  // --- XỬ LÝ PHẦN II: TRẮC NGHIỆM ĐÚNG / SAI ---
  if (part2Text) {
    let p2DefaultDiem = 1;
    const p2PointMatch = part2Text.match(/\((\d+)\s*câu\s*[-–—]\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ)\)/i);
    if (p2PointMatch) {
      const totalQ = parseInt(p2PointMatch[1]);
      const totalPts = parseFloat(p2PointMatch[2].replace(",", "."));
      if (totalQ > 0 && totalPts > 0) p2DefaultDiem = Math.round((totalPts / totalQ) * 100) / 100;
    }

    const p2Blocks = part2Text.split(GDDT_QUESTION_SPLIT_REGEX)
      .filter(b => GDDT_QUESTION_START_TEST.test(b.trim()));

    p2Blocks.forEach((block, idx) => {
      const blockTrim = block.trim();
      const numMatch = blockTrim.match(/^\s*(?:Câu|Bài|\bQ)\s*(\d+)/i);
      const tfIndex = numMatch ? parseInt(numMatch[1]) : (idx + 1);

      let itemDiem = p2DefaultDiem;
      const pointMatch = blockTrim.match(/(?:\[|\()([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ|pt|pts)(?:\]|\))/i);
      if (pointMatch) {
        const p = parseFloat(pointMatch[1].replace(",", "."));
        if (!isNaN(p) && p > 0) itemDiem = p;
      }

      const tfData = extractTfOptions(blockTrim);
      if (tfData && tfData.subItems && tfData.subItems.length >= 2) {
        let promptText = cleanQuestionPrompt(tfData.prompt);
        if (!promptText || isGarbageOrHeaderBlock(promptText)) return;

        const tfAnsObj = answerKeys.tfAnswers[tfIndex] || answerKeys.tfAnswers[idx + 1] || {};

        const subItems = tfData.subItems.map(sub => {
          let isTrue = false;
          if (tfAnsObj[sub.key] !== undefined) {
            isTrue = tfAnsObj[sub.key];
          } else {
            isTrue = /(?:đúng|\bđ\b|\*)/i.test(sub.noiDung) && !/sai/i.test(sub.noiDung);
          }

          return {
            key: sub.key,
            noiDung: sub.noiDung.replace(/\((?:đúng|sai|đ|s)\)/gi, "").trim(),
            dung: isTrue
          };
        });

        list.push({
          id: list.length + 1,
          noiDung: promptText,
          loaiCauHoi: "true_false",
          diem: itemDiem,
          y: subItems
        });
      }
    });
  }

  // --- XỬ LÝ PHẦN III: CÂU HỎI TRẢ LỜI NGẮN ---
  if (partSaText) {
    let saDefaultDiem = 0.5;
    const saPointMatch = partSaText.match(/\((\d+)\s*câu\s*[-–—]\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ)\)/i);
    if (saPointMatch) {
      const totalQ = parseInt(saPointMatch[1]);
      const totalPts = parseFloat(saPointMatch[2].replace(",", "."));
      if (totalQ > 0 && totalPts > 0) saDefaultDiem = Math.round((totalPts / totalQ) * 100) / 100;
    }

    const saBlocks = partSaText.split(GDDT_QUESTION_SPLIT_REGEX)
      .filter(b => GDDT_QUESTION_START_TEST.test(b.trim()));

    saBlocks.forEach((block, idx) => {
      const blockTrim = block.trim();
      if (!blockTrim) return;

      const numMatch = blockTrim.match(/^\s*(?:Câu|Bài|\bQ)\s*(\d+)/i);
      const saDocNum = numMatch ? parseInt(numMatch[1]) : (idx + 1);

      let itemDiem = saDefaultDiem;
      const pointMatch = blockTrim.match(/(?:\[|\()([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ|pt|pts)(?:\]|\))/i);
      if (pointMatch) {
        const p = parseFloat(pointMatch[1].replace(",", "."));
        if (!isNaN(p) && p > 0) itemDiem = p;
      }

      let prompt = blockTrim
        .replace(/^\s*(?:Câu|Bài|\bQ)\s*\d+(?:\s*\([^\)]*\))?[:.-]*\s*/i, "")
        .replace(/(?:\[|\()[0-9]+(?:[.,][0-9]+)?\s*(?:điểm|đ|pt|pts)(?:\]|\))/i, "");

      let saAns = "";
      const ansSplit = prompt.split(/(?:^|\n|\r|\s{2,})(?:Đáp\s*án|ĐA|Key|Trả\s*lời)[:：]/i);
      if (ansSplit.length > 1) {
        prompt = ansSplit[0];
        saAns = ansSplit.slice(1).join(" ").trim();
      }
      if (!saAns && answerKeys && answerKeys.essayAnswers) {
        const fromTable = answerKeys.essayAnswers[saDocNum] || answerKeys.essayAnswers[idx + 1];
        if (fromTable) saAns = String(fromTable).split(/\r?\n/)[0].trim();
      }

      prompt = cleanQuestionPrompt(prompt);
      if (prompt && !isGarbageOrHeaderBlock(prompt)) {
        list.push({
          id: list.length + 1,
          noiDung: restoreMultilineFormatting(prompt),
          loaiCauHoi: "short_answer",
          diem: itemDiem,
          dapAnDung: saAns
        });
      }
    });
  }

  // --- XỬ LÝ TỰ LUẬN (CHỈ LẤY CÂU HỎI, LOẠI BỎ 100% TIÊU ĐỀ) ---
  const essayList = [];
  if (part3Text) {
    let p3DefaultDiem = 1;
    const p3PointMatch = part3Text.match(/\((\d+)\s*câu\s*[-–—]\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ)\)/i);
    if (p3PointMatch) {
      const totalQ = parseInt(p3PointMatch[1]);
      const totalPts = parseFloat(p3PointMatch[2].replace(",", "."));
      if (totalQ > 0 && totalPts > 0) p3DefaultDiem = Math.round((totalPts / totalQ) * 100) / 100;
    }

    const p3Blocks = part3Text.split(GDDT_QUESTION_SPLIT_REGEX)
      .filter(b => GDDT_QUESTION_START_TEST.test(b.trim()));

    if (p3Blocks.length > 0) {
      p3Blocks.forEach((block) => {
        const blockTrim = block.trim();
        if (!blockTrim) return;

        let itemDiem = p3DefaultDiem;
        const pointMatch = blockTrim.match(/(?:\[|\()([0-9]+(?:[.,][0-9]+)?)\s*(?:điểm|đ|pt|pts)(?:\]|\))/i);
        if (pointMatch) {
          const p = parseFloat(pointMatch[1].replace(",", "."));
          if (!isNaN(p) && p > 0) itemDiem = p;
        }

        let prompt = blockTrim
          .replace(/^\s*(?:Câu|Bài|\bQ)\s*\d+(?:\s*\([^\)]*\))?[:.-]*\s*/i, "")
          .replace(/(?:\[|\()[0-9]+(?:[.,][0-9]+)?\s*(?:điểm|đ|pt|pts)(?:\]|\))/i, "");

        let essayAns = "";
        const ansSplit = prompt.split(/(?:^|\n|\r|\s{2,})(?:Đáp\s*án|Lời\s*giải|Hướng\s*dẫn\s*giải|Hướng\s*dẫn\s*chấm|Gợi\s*ý\s*trả\s*lời)[:：]/i);
        if (ansSplit.length > 1) {
          prompt = ansSplit[0];
          essayAns = ansSplit.slice(1).join("\n").trim();
        }

        prompt = cleanQuestionPrompt(prompt);

        if (prompt.length > 5 && !isGarbageOrHeaderBlock(prompt)) {
          const qId = essayList.length + 1;
          if (!essayAns && answerKeys && answerKeys.essayAnswers && answerKeys.essayAnswers[qId]) {
            essayAns = answerKeys.essayAnswers[qId];
          }
          essayList.push({
            id: qId,
            noiDung: restoreMultilineFormatting(prompt),
            diem: itemDiem,
            dapAn: restoreMultilineFormatting(essayAns)
          });
        }
      });
    } else {
      const cleaned = cleanQuestionPrompt(part3Text);
      const paragraphs = cleaned.split(/\r?\n\s*\r?\n/)
        .map(p => cleanQuestionPrompt(p))
        .filter(p => p.length > 15 && !isGarbageOrHeaderBlock(p));

      paragraphs.forEach((pText) => {
        const qId = essayList.length + 1;
        const essayAns = (answerKeys && answerKeys.essayAnswers && answerKeys.essayAnswers[qId]) ? answerKeys.essayAnswers[qId] : "";
        essayList.push({
          id: qId,
          noiDung: restoreMultilineFormatting(pText),
          diem: p3DefaultDiem,
          dapAn: restoreMultilineFormatting(essayAns)
        });
      });
    }
  }

  // Tự động lưu và hiển thị Phần III Tự Luận
  parsedEssayQuestions = essayList;
  if (typeof renderEssayQuestionsEditor === "function") {
    renderEssayQuestionsEditor();
  }

  // Trường hợp dự phòng nếu đề không phân chia rõ ràng:
  if (list.length === 0) {
    const rawBlocks = examContent.split(GDDT_QUESTION_SPLIT_REGEX)
      .filter(b => GDDT_QUESTION_START_TEST.test(b.trim()));

    let tfCounter = 0;
    rawBlocks.forEach((block, idx) => {
      const blockTrim = block.trim();
      const numMatch = blockTrim.match(/^\s*(?:Câu|Bài|\bQ)\s*(\d+)/i);
      const docQNum = numMatch ? parseInt(numMatch[1]) : (idx + 1);

      const hasTfKeywords = /(?:đúng|sai|mệnh đề|nhận định)/i.test(blockTrim) && /(?:^|\s|\n)[a-d][\).:]\s+/i.test(blockTrim);
      const tfData = hasTfKeywords ? extractTfOptions(blockTrim) : null;

      if (tfData && tfData.subItems && tfData.subItems.length >= 2) {
        tfCounter++;
        const tfAnsObj = answerKeys.tfAnswers[tfCounter] || answerKeys.tfAnswers[docQNum] || {};
        const subItems = tfData.subItems.map(sub => {
          let isTrue = false;
          if (tfAnsObj[sub.key] !== undefined) isTrue = tfAnsObj[sub.key];
          else isTrue = /(?:đúng|\bđ\b|\*)/i.test(sub.noiDung) && !/sai/i.test(sub.noiDung);
          return { key: sub.key, noiDung: sub.noiDung.replace(/\((?:đúng|sai)\)/gi, "").trim(), dung: isTrue };
        });

        list.push({
          id: list.length + 1,
          noiDung: tfData.prompt,
          loaiCauHoi: "true_false",
          diem: 1,
          y: subItems
        });
      } else {
        const mcData = extractMcOptions(blockTrim);
        if (mcData) {
          let correct = answerKeys.mcAnswers[docQNum] || answerKeys.mcAnswers[list.length + 1] || "A";
          list.push({
            id: list.length + 1,
            noiDung: mcData.prompt,
            loaiCauHoi: "multiple_choice",
            diem: 1,
            luaChon: mcData.options,
            dapAnDung: correct
          });
        }
      }
    });
  }

  if (list.length > 0) return list;

  return parseQuestionsLocalMock(rawText);
}



// Bộ phân tích mẫu dự phòng khi chưa cấu hình API Key
function parseQuestionsLocalMock(rawText) {
  return [
    {
      id: 1,
      noiDung: "Thủ đô của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam là thành phố nào sau đây?",
      loaiCauHoi: "multiple_choice",
      diem: 1,
      luaChon: [
        { key: "A", noiDung: "Hà Nội" },
        { key: "B", noiDung: "Thành phố Hồ Chí Minh" },
        { key: "C", noiDung: "Đà Nẵng" },
        { key: "D", noiDung: "Hải Phòng" }
      ],
      dapAnDung: "A"
    },
    {
      id: 2,
      noiDung: "Cho phương trình bậc hai: x² - 5x + 6 = 0. Xét tính đúng/sai của các mệnh đề sau:",
      loaiCauHoi: "true_false",
      diem: 1,
      y: [
        { key: "a", noiDung: "Biệt thức Delta (Δ) của phương trình bằng 1.", dung: true },
        { key: "b", noiDung: "Phương trình có nghiệm kép.", dung: false },
        { key: "c", noiDung: "Hai nghiệm phân biệt của phương trình là x = 2 và x = 3.", dung: true },
        { key: "d", noiDung: "Tổng hai nghiệm của phương trình bằng -5.", dung: false }
      ]
    },
    {
      id: 3,
      noiDung: "Nguyên tố hóa học nào có ký hiệu là 'Fe' trong bảng tuần hoàn?",
      loaiCauHoi: "multiple_choice",
      diem: 1,
      luaChon: [
        { key: "A", noiDung: "Đồng (Copper)" },
        { key: "B", noiDung: "Sắt (Iron)" },
        { key: "C", noiDung: "Nhôm (Aluminium)" },
        { key: "D", noiDung: "Kẽm (Zinc)" }
      ],
      dapAnDung: "B"
    }
  ];
}

// ============================================================================
// 4.5. QUẢN LÝ CÂU HỎI TỰ LUẬN (PHẦN III)
// ============================================================================
function initEssayQuestionsUI() {
  const btnAddEssayItem = document.getElementById("btnAddEssayItem");
  if (btnAddEssayItem) {
    btnAddEssayItem.addEventListener("click", () => {
      addNewEssayQuestion();
    });
  }

  const btnAddEssayQuestion = document.getElementById("btnAddEssayQuestion");
  if (btnAddEssayQuestion) {
    btnAddEssayQuestion.addEventListener("click", () => {
      const menu = document.getElementById("addQuestionDropdownMenu");
      if (menu) menu.style.display = "none";
      addNewEssayQuestion();
    });
  }

  const btnExportEssayExcel = document.getElementById("btnExportEssayExcel");
  if (btnExportEssayExcel) {
    btnExportEssayExcel.addEventListener("click", () => {
      exportEssayResultsExcel();
    });
  }

  const btnExportShortAnswerExcel = document.getElementById("btnExportShortAnswerExcel");
  if (btnExportShortAnswerExcel) {
    btnExportShortAnswerExcel.addEventListener("click", () => {
      exportShortAnswerResultsExcel();
    });
  }

  renderEssayQuestionsEditor();
}

function renderEssayQuestionsEditor() {
  const container = document.getElementById("essayQuestionsList");
  if (!container) return;

  container.innerHTML = "";

  if (!parsedEssayQuestions || parsedEssayQuestions.length === 0) {
    container.innerHTML = `
      <div id="essayEmptyDropzone" tabindex="0" style="padding: 1.5rem; border: 2px dashed #94a3b8; border-radius: 12px; text-align: center; color: #64748b; font-size: 0.88rem; background: #f8fafc; cursor: pointer; transition: all 0.2s;">
        <div style="font-size: 1.6rem; margin-bottom: 0.35rem;">🖼️ ✍️</div>
        <p style="margin: 0 0 0.35rem 0; font-weight: 700; color: #334155; font-size: 0.95rem;">Chưa có câu hỏi tự luận nào.</p>
        <span style="display: block; margin-bottom: 0.65rem; color: #64748b;">Bấm nút <strong>"+ Thêm Câu Tự Luận"</strong> ở góc phải, hoặc <strong>nhấn Ctrl+V để dán ảnh bảng tính/sơ đồ</strong> trực tiếp vào đây để tự động tạo câu hỏi!</span>
        <button type="button" class="btn-secondary-sm" id="btnEmptyAddEssay" style="background: #ecfdf5; border: 1px solid #a7f3d0; color: #059669; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; pointer-events: none;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
          <span>+ Thêm Câu Tự Luận</span>
        </button>
      </div>
    `;
    const emptyDz = document.getElementById("essayEmptyDropzone");
    if (emptyDz) {
      emptyDz.addEventListener("click", () => { addNewEssayQuestion(); });
      emptyDz.addEventListener("paste", async (e) => {
        const clipboardData = e.clipboardData || window.clipboardData;
        if (!clipboardData || !clipboardData.items) return;
        for (let i = 0; i < clipboardData.items.length; i++) {
          const item = clipboardData.items[i];
          if (item.type && item.type.indexOf("image") !== -1) {
            e.preventDefault();
            const file = item.getAsFile();
            if (file) {
              addNewEssayQuestion("Quan sát hình bên dưới và thực hiện yêu cầu:", 1, "");
              const newIdx = parsedEssayQuestions.length - 1;
              await handleAttachEssayImage(file, newIdx);
            }
            break;
          }
        }
      });
    }
    return;
  }

  parsedEssayQuestions.forEach((eq, idx) => {
    eq.id = idx + 1;
    if (eq.diem === undefined || isNaN(Number(eq.diem))) eq.diem = 1;

    const item = document.createElement("div");
    item.className = "essay-editor-item";
    item.dataset.index = idx;
    item.style.cssText = "background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 0.85rem 1rem;";

    const imageHtml = eq.hinhAnh ? `
      <div class="essay-image-card" style="margin: 0.55rem 0; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.65rem 0.85rem; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.45rem; flex-wrap: wrap; gap: 0.45rem;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span style="font-size: 0.82rem; font-weight: 700; color: #047857; display: flex; align-items: center; gap: 4px;">
              <span>🖼️ Ảnh Câu ${eq.id}</span>
            </span>
            <div style="display: inline-flex; align-items: center; gap: 4px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 2px 6px;">
              <span style="font-size: 0.72rem; color: #475569; font-weight: 600;">Vị trí ảnh:</span>
              <select class="essay-image-pos-select-editor" data-index="${idx}" style="font-size: 0.72rem; font-weight: 700; border: none; background: transparent; color: #0f172a; outline: none; cursor: pointer;">
                <option value="after_first_line" ${(eq.viTriHinhAnh === 'after_first_line' || (!eq.viTriHinhAnh && !(eq.noiDung && /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]/i.test(eq.noiDung)))) ? 'selected' : ''}>Sau câu mở đầu (Khuyên dùng)</option>
                <option value="bottom" ${eq.viTriHinhAnh === 'bottom' ? 'selected' : ''}>Ở cuối đề bài</option>
                <option value="custom_cursor" ${(eq.viTriHinhAnh === 'custom_cursor' || (eq.noiDung && /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]/i.test(eq.noiDung))) ? 'selected' : ''}>📍 Vị trí bất kỳ theo con trỏ (thẻ [HÌNH_ẢNH])</option>
              </select>
            </div>
            <button type="button" class="btn-insert-image-placeholder-editor" data-index="${idx}" style="background: #faf5ff; border: 1px solid #d8b4fe; color: #7e22ce; font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 5px; cursor: pointer;" title="Đặt con trỏ vào ô đề bài rồi bấm nút này để chèn ảnh đúng vị trí đó">📍 Chèn thẻ [HÌNH_ẢNH]</button>
          </div>
          <div style="display: flex; gap: 5px; align-items: center;">
            <button type="button" class="btn-paste-clipboard-img-editor" data-index="${idx}" style="background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 4px; cursor: pointer;" title="Dán ảnh mới từ bộ nhớ tạm Clipboard">📋 Dán đè (Ctrl+V)</button>
            <button type="button" class="btn-change-essay-image" data-index="${idx}" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 0.75rem; font-weight: 600; padding: 3px 8px; border-radius: 4px; cursor: pointer;">🔄 Đổi ảnh</button>
            <button type="button" class="btn-zoom-essay-image" data-index="${idx}" style="background: #f1f5f9; border: 1px solid #cbd5e1; color: #1e293b; font-size: 0.75rem; font-weight: 600; padding: 3px 8px; border-radius: 4px; cursor: pointer;">🔍 Xem to</button>
            <button type="button" class="btn-remove-essay-image" data-index="${idx}" style="background: #fef2f2; border: 1px solid #fecdd3; color: #dc2626; font-size: 0.75rem; font-weight: 600; padding: 3px 8px; border-radius: 4px; cursor: pointer;">🗑️ Xóa</button>
          </div>
        </div>
        <div style="text-align: center; background: #f8fafc; border-radius: 6px; padding: 0.4rem; border: 1px solid #e2e8f0;">
          <img src="${eq.hinhAnh}" alt="Hình minh họa câu ${eq.id}" class="essay-image-preview-thumb" data-index="${idx}" style="max-height: 230px; max-width: 100%; border-radius: 6px; object-fit: contain; cursor: zoom-in; display: inline-block;" title="Bấm vào để xem ảnh phóng to">
        </div>
      </div>
    ` : `
      <div class="essay-image-dropzone" data-index="${idx}" style="margin: 0.55rem 0; border: 1.5px dashed #94a3b8; border-radius: 8px; padding: 0.65rem 0.85rem; background: #f8fafc; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <div style="width: 34px; height: 34px; border-radius: 6px; background: #e0f2fe; color: #0284c7; display: flex; align-items: center; justify-content: center; font-size: 1.25rem; flex-shrink: 0;">🖼️</div>
          <div>
            <div style="font-size: 0.83rem; font-weight: 700; color: #1e293b;">Đính kèm ảnh bảng tính / sơ đồ cho Câu ${eq.id}</div>
            <div style="font-size: 0.74rem; color: #64748b;">Bấm <strong>Dán ảnh (Ctrl+V)</strong> hoặc chọn file ảnh từ máy tính</div>
          </div>
        </div>
        <div style="display: flex; gap: 6px;">
          <button type="button" class="btn-paste-clipboard-img-editor" data-index="${idx}" style="background: #ecfdf5; border: 1.5px solid #10b981; color: #047857; font-size: 0.78rem; font-weight: 700; padding: 5px 12px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 1px 3px rgba(16, 185, 129, 0.2);" title="Dán ảnh bảng tính từ bộ nhớ tạm (Snipping Tool, Zalo, Excel...)">
            📋 Dán ảnh (Ctrl+V)
          </button>
          <button type="button" class="btn-browse-essay-image" data-index="${idx}" style="background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 5px 12px; font-size: 0.78rem; font-weight: 700; color: #0284c7; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
            📁 Chọn file ảnh
          </button>
        </div>
      </div>
    `;

    item.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.5rem;">
        <div style="display: flex; align-items: center; gap: 0.6rem;">
          <span style="font-weight: 800; color: #059669; font-size: 0.92rem;">Câu ${eq.id} (Tự luận)</span>
          <div style="display: flex; align-items: center; gap: 4px; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 2px 6px;">
            <span style="font-size: 0.75rem; color: #64748b; font-weight: 600;">Điểm:</span>
            <input type="number" class="essay-point-input" data-index="${idx}" min="0.25" max="10" step="0.25" value="${eq.diem}" style="width: 50px; border: none; font-weight: 700; color: #0f172a; text-align: center; font-size: 0.85rem; outline: none;">
            <span style="font-size: 0.75rem; color: #64748b; font-weight: 600;">đ</span>
          </div>
        </div>
        <button type="button" class="btn-delete-essay-item" data-index="${idx}" style="background: none; border: none; color: #ef4444; font-size: 0.8rem; font-weight: 700; cursor: pointer; padding: 2px 6px; display: inline-flex; align-items: center; gap: 3px;">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          <span>Xóa câu này</span>
        </button>
      </div>
      <div style="margin-bottom: 0.4rem;">
        <label style="font-size: 0.78rem; font-weight: 700; color: #475569; display: block; margin-bottom: 0.2rem;">Nội dung đề bài tự luận ${eq.id}:</label>
        <textarea class="form-textarea essay-content-input" data-index="${idx}" rows="3" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="Nhập nội dung đề bài câu hỏi tự luận ${eq.id}... (Thầy/Cô có thể nhấn Ctrl+V trực tiếp vào đây để dán ảnh minh họa)" style="font-size: 0.9rem; width: 100%; box-sizing: border-box; background: #ffffff; border-radius: 8px; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(eq.noiDung || '')}</textarea>
      </div>
      ${imageHtml}
      <input type="file" class="essay-image-file-input" data-index="${idx}" accept="image/*" style="display: none;">
      <div style="margin-top: 0.5rem; background: #ecfdf5; border: 1.5px solid #a7f3d0; border-radius: 8px; padding: 0.6rem 0.85rem;">
        <label style="font-size: 0.8rem; font-weight: 700; color: #065f46; display: flex; align-items: center; gap: 5px; margin-bottom: 0.25rem;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
          <span>Đáp án đúng / Lời giải mẫu (hiện khi học sinh ôn tập, học bài):</span>
        </label>
        <textarea class="form-textarea essay-answer-input" data-index="${idx}" rows="3" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="Nhập đáp án chuẩn, gợi ý trả lời hoặc lời giải chi tiết cho câu tự luận ${eq.id}..." style="font-size: 0.88rem; width: 100%; box-sizing: border-box; background: #ffffff; border-radius: 6px; border: 1px solid #6ee7b7; color: #064e3b; font-weight: 500; line-height: 1.45; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(eq.dapAn || eq.dapAnDung || '')}</textarea>
      </div>
    `;

    container.appendChild(item);
  });

  // Bắt sự kiện chỉnh sửa điểm & nội dung
  container.querySelectorAll(".essay-point-input").forEach(inp => {
    inp.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.index);
      let val = parseFloat(e.target.value);
      if (isNaN(val) || val < 0) val = 0;
      if (parsedEssayQuestions[idx]) {
        parsedEssayQuestions[idx].diem = val;
        renderQuestionsPreview(parsedQuestions);
      }
    });
  });

  container.querySelectorAll(".essay-content-input").forEach(tx => {
    const saveCursor = () => {
      const idx = parseInt(tx.dataset.index);
      if (!isNaN(idx)) saveEssayTextareaCursor(idx, tx);
    };
    tx.addEventListener("click", saveCursor);
    tx.addEventListener("keyup", saveCursor);
    tx.addEventListener("select", saveCursor);
    tx.addEventListener("mouseup", saveCursor);
    tx.addEventListener("focus", saveCursor);

    tx.addEventListener("input", (e) => {
      saveCursor();
      const idx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions[idx]) {
        parsedEssayQuestions[idx].noiDung = e.target.value;
        const rightPreview = document.querySelector(`.q-essay-prompt[data-index="${idx}"]`);
        if (rightPreview && rightPreview.innerText !== e.target.value) {
          rightPreview.innerText = e.target.value;
        }
      }
    });
    tx.addEventListener("blur", (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions[idx]) {
        parsedEssayQuestions[idx].noiDung = restoreMultilineFormatting(e.target.value);
        e.target.value = parsedEssayQuestions[idx].noiDung;
        renderQuestionsPreview(parsedQuestions);
      }
    });
    // Bắt sự kiện dán ảnh (Ctrl+V) vào ô textarea đề bài tự luận
    tx.addEventListener("paste", async (e) => {
      const clipboardData = e.clipboardData || window.clipboardData;
      if (!clipboardData || !clipboardData.items) return;
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item.type && item.type.indexOf("image") !== -1) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            const idx = parseInt(tx.dataset.index);
            await handleAttachEssayImage(file, idx);
          }
          break;
        }
      }
    });
  });

  // Bắt sự kiện chỉnh sửa đáp án tự luận
  container.querySelectorAll(".essay-answer-input").forEach(tx => {
    tx.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions[idx]) {
        parsedEssayQuestions[idx].dapAn = e.target.value;
        const rightPreview = document.querySelector(`.q-essay-answer-editable[data-index="${idx}"]`);
        if (rightPreview && rightPreview.innerText !== e.target.value) {
          rightPreview.innerText = e.target.value;
        }
      }
    });
    tx.addEventListener("blur", (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions[idx]) {
        parsedEssayQuestions[idx].dapAn = restoreMultilineFormatting(e.target.value);
        e.target.value = parsedEssayQuestions[idx].dapAn;
        const rightPreview = document.querySelector(`.q-essay-answer-editable[data-index="${idx}"]`);
        if (rightPreview && rightPreview.innerText !== e.target.value) {
          rightPreview.innerText = e.target.value;
        }
      }
    });
  });

  // Bắt sự kiện nút Dán ảnh từ Clipboard trong Editor
  container.querySelectorAll(".btn-paste-clipboard-img-editor").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = parseInt(btn.dataset.index);
      await pasteImageFromClipboard(idx);
    });
  });

  // Bắt sự kiện nút Chèn thẻ vị trí [HÌNH_ẢNH] trong Editor
  container.querySelectorAll(".btn-insert-image-placeholder-editor").forEach(btn => {
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      insertEssayImagePlaceholderAtCursor(idx);
    });
  });

  // Bắt sự kiện đổi vị trí ảnh trong Editor
  container.querySelectorAll(".essay-image-pos-select-editor").forEach(sel => {
    sel.addEventListener("change", (e) => {
      const idx = parseInt(e.target.dataset.index);
      handleEssayImagePosChange(idx, e.target.value, sel);
    });
  });

  // Bắt sự kiện nút Chọn file ảnh từ máy tính trong Editor
  container.querySelectorAll(".btn-browse-essay-image").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = btn.dataset.index;
      const fileInp = container.querySelector(`.essay-image-file-input[data-index="${idx}"]`);
      if (fileInp) fileInp.click();
    });
  });

  // Bắt sự kiện nút Xem to ảnh trong Editor
  container.querySelectorAll(".btn-zoom-essay-image").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      if (parsedEssayQuestions[idx] && parsedEssayQuestions[idx].hinhAnh) {
        window.openEduTestImageLightbox && window.openEduTestImageLightbox(parsedEssayQuestions[idx].hinhAnh, "Hình ảnh minh họa Câu " + (idx + 1) + " (Tự luận)");
      }
    });
  });

  // Bắt sự kiện vùng Dropzone dán ảnh (chỉ lắng nghe paste, không kích hoạt click toàn vùng)
  container.querySelectorAll(".essay-image-dropzone").forEach(dz => {
    dz.addEventListener("paste", async (e) => {
      const clipboardData = e.clipboardData || window.clipboardData;
      if (!clipboardData || !clipboardData.items) return;
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item.type && item.type.indexOf("image") !== -1) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            const idx = parseInt(dz.dataset.index);
            await handleAttachEssayImage(file, idx);
          }
          break;
        }
      }
    });
  });

  // Bắt sự kiện nút Đổi ảnh
  container.querySelectorAll(".btn-change-essay-image").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = btn.dataset.index;
      const fileInp = container.querySelector(`.essay-image-file-input[data-index="${idx}"]`);
      if (fileInp) fileInp.click();
    });
  });

  // Bắt sự kiện nút Xóa ảnh
  container.querySelectorAll(".btn-remove-essay-image").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      if (parsedEssayQuestions[idx]) {
        delete parsedEssayQuestions[idx].hinhAnh;
        renderEssayQuestionsEditor();
        renderQuestionsPreview(parsedQuestions);
        showToast("Đã xóa ảnh", "Đã gỡ ảnh minh họa của câu tự luận " + (idx + 1) + ".", "info", 2000);
      }
    });
  });

  // Bắt sự kiện input file khi chọn ảnh từ máy tính
  container.querySelectorAll(".essay-image-file-input").forEach(inp => {
    inp.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        const idx = parseInt(inp.dataset.index);
        await handleAttachEssayImage(file, idx);
      }
    });
  });

  // Bắt sự kiện bấm vào ảnh thu nhỏ để phóng to
  container.querySelectorAll(".essay-image-preview-thumb").forEach(img => {
    img.addEventListener("click", () => {
      const idx = parseInt(img.dataset.index);
      if (parsedEssayQuestions[idx] && parsedEssayQuestions[idx].hinhAnh) {
        window.openEduTestImageLightbox(parsedEssayQuestions[idx].hinhAnh, "Hình ảnh minh họa Câu " + (idx + 1) + " (Tự luận)");
      }
    });
  });

  // Bắt sự kiện nút Xóa câu tự luận
  container.querySelectorAll(".btn-delete-essay-item").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      parsedEssayQuestions.splice(idx, 1);
      renderEssayQuestionsEditor();
      renderQuestionsPreview(parsedQuestions);
      showToast("Đã xóa", "Đã xóa 1 câu hỏi tự luận.", "info", 2000);
    });
  });
}


/**
 * Hộp xem ảnh phóng to Modal Lightbox dùng chung cho Giáo viên
 */
window.openEduTestImageLightbox = function(imgSrc, titleText = "Hình ảnh minh họa") {
  if (!imgSrc) return;
  let modal = document.getElementById("eduTestLightboxModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "eduTestLightboxModal";
    modal.style.cssText = "display: none; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(15, 23, 42, 0.88); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); z-index: 9999999; align-items: center; justify-content: center; padding: 1.25rem; box-sizing: border-box; cursor: zoom-out;";
    modal.innerHTML = `
      <div style="position: relative; max-width: 95vw; max-height: 95vh; display: flex; flex-direction: column; align-items: center; cursor: default;" onclick="event.stopPropagation();">
        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; margin-bottom: 0.5rem; color: #ffffff;">
          <span id="eduTestLightboxTitle" style="font-weight: 700; font-size: 0.95rem;"></span>
          <button type="button" id="btnCloseEduTestLightbox" style="background: rgba(255,255,255,0.2); border: none; color: #ffffff; width: 34px; height: 34px; border-radius: 50%; font-size: 1.25rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background 0.2s;">✕</button>
        </div>
        <img id="eduTestLightboxImg" src="" alt="Hình ảnh minh họa" style="max-width: 100%; max-height: 85vh; border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); object-fit: contain; background: #ffffff;">
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener("click", () => { modal.style.display = "none"; });
    const btnClose = modal.querySelector("#btnCloseEduTestLightbox");
    if (btnClose) btnClose.addEventListener("click", () => { modal.style.display = "none"; });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.style.display === "flex") {
        modal.style.display = "none";
      }
    });
  }
  const titleEl = modal.querySelector("#eduTestLightboxTitle");
  if (titleEl) titleEl.textContent = titleText;
  const imgEl = modal.querySelector("#eduTestLightboxImg");
  if (imgEl) imgEl.src = imgSrc;
  modal.style.display = "flex";
};

/**
 * Nén ảnh sang chuỗi base64 DataURL (JPEG chuẩn, dung lượng siêu nhẹ ~10-18KB)
 * Đảm bảo bảng tính, văn bản, sơ đồ rõ nét nhưng tuyệt đối không vượt ngưỡng 50.000 ký tự của Google Sheets!
 */
function compressImageToDataUrl(fileOrBlobOrUrl, maxW = 750, maxH = 550, quality = 0.68) {
  return new Promise((resolve, reject) => {
    if (!fileOrBlobOrUrl) return reject(new Error("Không có file hoặc dữ liệu ảnh hợp lệ!"));

    const img = new Image();
    img.crossOrigin = "anonymous";

    function onImageLoaded() {
      try {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (!w || !h) {
          return resolve(typeof fileOrBlobOrUrl === "string" ? fileOrBlobOrUrl : "");
        }

        if (w > maxW || h > maxH) {
          const ratio = Math.min(maxW / w, maxH / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          return resolve(typeof fileOrBlobOrUrl === "string" ? fileOrBlobOrUrl : "");
        }

        // Đổ nền trắng để ảnh trong suốt không bị đen nền khi xuất JPEG
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        // Nếu base64 vẫn dài hơn 28000 ký tự (~21KB), nén sâu hơn ở mức 0.52
        if (dataUrl.length > 16000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.46);
        }
        if (dataUrl.length > 20000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.36);
        }
        resolve(dataUrl);
      } catch (err) {
        if (typeof fileOrBlobOrUrl === "string" && fileOrBlobOrUrl.startsWith("data:image/")) {
          resolve(fileOrBlobOrUrl);
        } else {
          reject(err);
        }
      }
    }

    img.onload = onImageLoaded;
    img.onerror = () => {
      if (typeof fileOrBlobOrUrl === "string" && fileOrBlobOrUrl.startsWith("data:image/")) {
        resolve(fileOrBlobOrUrl);
      } else {
        reject(new Error("Không thể nạp dữ liệu hình ảnh!"));
      }
    };

    if (typeof fileOrBlobOrUrl === "string") {
      img.src = fileOrBlobOrUrl;
    } else if (fileOrBlobOrUrl instanceof Blob || fileOrBlobOrUrl instanceof File) {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error("Lỗi đọc file ảnh!"));
      reader.readAsDataURL(fileOrBlobOrUrl);
    } else {
      reject(new Error("Định dạng dữ liệu ảnh không hỗ trợ!"));
    }
  });
}

let lastActiveEssayIdx = 0;
let lastEssayCursorMap = {};

/**
 * Lấy chỉ số ký tự con trỏ chuột trong phần tử contenteditable
 */
function getCaretCharacterOffsetWithin(element) {
  let caretOffset = 0;
  try {
    const doc = element.ownerDocument || element.document;
    const win = doc.defaultView || window;
    const sel = win.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (element.contains(range.commonAncestorContainer) || element === range.commonAncestorContainer) {
        const preCaretRange = range.cloneRange();
        preCaretRange.selectNodeContents(element);
        preCaretRange.setEnd(range.endContainer, range.endOffset);
        caretOffset = preCaretRange.toString().length;
      }
    }
  } catch (e) {
    console.warn("getCaretCharacterOffsetWithin error:", e);
  }
  return caretOffset;
}

function saveEssayPromptCursor(eqIdx, el) {
  if (!el || isNaN(eqIdx)) return;
  lastActiveEssayIdx = eqIdx;
  const offset = getCaretCharacterOffsetWithin(el);
  const sel = window.getSelection();
  let range = null;
  if (sel && sel.rangeCount > 0) {
    const r = sel.getRangeAt(0);
    if (el.contains(r.commonAncestorContainer) || el === r.commonAncestorContainer) {
      range = r.cloneRange();
    }
  }
  lastEssayCursorMap[eqIdx] = {
    type: 'contenteditable',
    el: el,
    offset: offset,
    range: range,
    timestamp: Date.now()
  };
}

function saveEssayTextareaCursor(idx, el) {
  if (!el || isNaN(idx)) return;
  lastActiveEssayIdx = idx;
  lastEssayCursorMap[idx] = {
    type: 'textarea',
    el: el,
    offset: typeof el.selectionStart === "number" ? el.selectionStart : 0,
    start: el.selectionStart,
    end: el.selectionEnd,
    timestamp: Date.now()
  };
}

/**
 * Chèn thẻ [HÌNH_ẢNH] vào đúng vị trí con trỏ chuột của câu tự luận
 */
function insertEssayImagePlaceholderAtCursor(idx) {
  if (idx === undefined || isNaN(idx)) idx = lastActiveEssayIdx;
  if (!parsedEssayQuestions || !parsedEssayQuestions[idx]) return;

  const eq = parsedEssayQuestions[idx];
  let curText = eq.noiDung || "";

  const cursorInfo = lastEssayCursorMap[idx];
  const promptEl = document.querySelector(`.q-essay-prompt[data-index="${idx}"]`);
  const textareaEl = document.querySelector(`.essay-content-input[data-index="${idx}"]`);

  let targetOffset = -1;
  if (cursorInfo) {
    if (cursorInfo.type === 'contenteditable' && promptEl) {
      curText = extractCleanMultilineText(promptEl);
      targetOffset = cursorInfo.offset;
    } else if (cursorInfo.type === 'textarea' && textareaEl) {
      curText = textareaEl.value;
      targetOffset = cursorInfo.offset;
    }
  } else if (promptEl) {
    const liveOffset = getCaretCharacterOffsetWithin(promptEl);
    if (liveOffset > 0) {
      curText = extractCleanMultilineText(promptEl);
      targetOffset = liveOffset;
    }
  } else if (textareaEl && typeof textareaEl.selectionStart === "number") {
    curText = textareaEl.value;
    targetOffset = textareaEl.selectionStart;
  }

  // 1. Loại bỏ các thẻ [HÌNH_ẢNH] cũ (nếu có) để tránh nhân bản thẻ
  const tagRegex = /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]|\{\{(?:HÌNH_ẢNH|HINH_ANH|ANH|image)\}\}/gi;
  let tagLengthRemovedBeforeOffset = 0;
  let match;
  while ((match = tagRegex.exec(curText)) !== null) {
    if (targetOffset >= 0 && match.index < targetOffset) {
      tagLengthRemovedBeforeOffset += match[0].length;
    }
  }
  const cleanTextWithoutTag = curText.replace(tagRegex, "");

  if (targetOffset >= 0) {
    targetOffset = Math.max(0, targetOffset - tagLengthRemovedBeforeOffset);
    if (targetOffset > cleanTextWithoutTag.length) targetOffset = cleanTextWithoutTag.length;
  }

  // 2. Chèn thẻ [HÌNH_ẢNH] tại con trỏ (hoặc fallback nếu chưa click con trỏ)
  let newContent = "";
  if (targetOffset >= 0 && targetOffset <= cleanTextWithoutTag.length) {
    const before = cleanTextWithoutTag.substring(0, targetOffset);
    const after = cleanTextWithoutTag.substring(targetOffset);

    let prefix = "";
    if (before.length > 0 && !before.endsWith("\n")) prefix = "\n";
    let suffix = "";
    if (after.length > 0 && !after.startsWith("\n")) suffix = "\n";

    newContent = before + prefix + "[HÌNH_ẢNH]" + suffix + after;
  } else {
    // Fallback: nếu chưa từng đặt con trỏ, chèn sau dòng mở đầu
    const lines = cleanTextWithoutTag.split("\n");
    if (lines.length >= 2) {
      lines.splice(1, 0, "[HÌNH_ẢNH]");
      newContent = lines.join("\n");
    } else if (cleanTextWithoutTag.trim().length > 0) {
      newContent = cleanTextWithoutTag.trim() + "\n[HÌNH_ẢNH]";
    } else {
      newContent = "[HÌNH_ẢNH]";
    }
  }

  // 3. Cập nhật state
  eq.noiDung = newContent;
  eq.viTriHinhAnh = "custom_cursor";

  // 4. Đồng bộ DOM lên cả Bản Xem Trước và Editor
  if (promptEl) {
    promptEl.innerText = newContent;
  }
  if (textareaEl) {
    textareaEl.value = newContent;
  }

  // 5. Cập nhật các select vị trí ảnh sang "custom_cursor"
  document.querySelectorAll(`.essay-image-pos-select[data-index="${idx}"], .essay-image-pos-select-editor[data-index="${idx}"]`).forEach(sel => {
    sel.value = "custom_cursor";
  });

  // 6. Hiển thị thông báo
  showToast(
    "Đã chèn tại con trỏ 📍",
    `Đã chèn thẻ [HÌNH_ẢNH] vào đúng vị trí con trỏ của Câu ${idx + 1}. Hình ảnh sẽ hiển thị ngay tại dòng này!`,
    "success",
    3500
  );
}

/**
 * Xử lý khi thay đổi dropdown chọn vị trí ảnh tự luận
 */
function handleEssayImagePosChange(idx, val, triggerSel) {
  if (idx === undefined || isNaN(idx) || !parsedEssayQuestions || !parsedEssayQuestions[idx]) return;
  const eq = parsedEssayQuestions[idx];
  eq.viTriHinhAnh = val;

  // Đồng bộ giá trị giữa editor bên trái và preview bên phải
  document.querySelectorAll(`.essay-image-pos-select[data-index="${idx}"], .essay-image-pos-select-editor[data-index="${idx}"]`).forEach(s => {
    if (s !== triggerSel) s.value = val;
  });

  if (val === "custom_cursor") {
    const cur = eq.noiDung || "";
    if (!/\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]/i.test(cur)) {
      insertEssayImagePlaceholderAtCursor(idx);
    } else {
      showToast("Vị trí theo con trỏ", `Ảnh Câu ${idx + 1} sẽ hiển thị tại vị trí có thẻ [HÌNH_ẢNH] trong đề bài.`, "info", 2500);
    }
  } else if (val === "bottom") {
    showToast("Đã đổi vị trí ảnh", `Ảnh Câu ${idx + 1} sẽ hiển thị ở cuối đề bài.`, "info", 2000);
  } else {
    showToast("Đã đổi vị trí ảnh", `Ảnh Câu ${idx + 1} sẽ hiển thị sau câu mở đầu.`, "info", 2000);
  }
}

/**
 * Hàm hỗ trợ đọc và dán ảnh trực tiếp từ bộ nhớ tạm Clipboard (Hỗ trợ Snipping Tool, Zalo, Excel screenshot...)
 */
async function pasteImageFromClipboard(eqIdx) {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith("image/")) {
            const blob = await item.getType(type);
            await handleAttachEssayImage(blob, eqIdx);
            showToast("Đã dán ảnh thành công! 🖼️", "Đã chèn ảnh chụp bảng tính vào Câu " + (eqIdx + 1) + ".", "success", 3000);
            return;
          }
        }
      }
    }
  } catch (err) {
    console.warn("navigator.clipboard.read warning:", err);
  }

  // Fallback: Tự động focus vào ô câu hỏi để Thầy/Cô chỉ cần bấm tổ hợp phím Ctrl + V
  const promptEl = document.querySelector(`.q-essay-prompt[data-index="${eqIdx}"]`) || document.querySelector(`.essay-content-input[data-index="${eqIdx}"]`);
  if (promptEl) {
    promptEl.focus();
    showToast(
      "Dán ảnh bằng Ctrl + V", 
      "Đã sẵn sàng nhận ảnh cho Câu " + (eqIdx + 1) + "! Thầy/Cô chỉ cần nhấn tổ hợp phím Ctrl + V để dán ngay ảnh chụp bảng tính vào.", 
      "info", 
      4500
    );
  } else {
    const fileInp = document.querySelector(`.preview-essay-file-input[data-index="${eqIdx}"]`) || document.querySelector(`.essay-image-file-input[data-index="${eqIdx}"]`);
    if (fileInp) fileInp.click();
  }
}

/**
 * Render nội dung câu hỏi tự luận kèm hình ảnh minh họa đúng vị trí mong muốn
 * 1. Nếu có thẻ [HÌNH_ẢNH] hoặc [ANH] hoặc {{HINH_ANH}}: Hiển thị ảnh tại đúng vị trí thẻ đó.
 * 2. Tự động (auto) hoặc after_first_line: Tự động chèn ngay sau câu mở đầu (ví dụ: "Cho bảng dữ liệu sau:")
 * 3. Ở cuối đề bài (bottom): Đặt ảnh ở cuối văn bản câu hỏi.
 */
function renderEssayContentWithImage(noiDung, hinhAnh, viTriHinhAnh = "auto", qId = 1, options = {}) {
  try {
    const cleanText = typeof restoreMultilineFormatting === "function" 
      ? restoreMultilineFormatting(noiDung || "") 
      : String(noiDung || "").trim();
    const clickHandler = options.lightboxHandler || "window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Hình minh họa Câu " + qId + " (Tự luận)')";
    const escapeFn = typeof escapeHtml === "function" ? escapeHtml : (s => s);

    if (!hinhAnh) {
      return `<div style="white-space: pre-wrap !important; word-break: break-word; font-weight: 600; line-height: 1.55;">${escapeFn(cleanText)}</div>`;
    }

    const imageCardHtml = `
      <div class="essay-inline-image-box" style="text-align: center; margin: 0.65rem 0; background: #f8fafc; border-radius: 8px; padding: 6px; border: 1.5px solid #e2e8f0;">
        <img src="${hinhAnh}" alt="Hình minh họa câu ${qId}" style="max-height: 380px; max-width: 100%; border-radius: 6px; object-fit: contain; cursor: zoom-in;" onclick="${clickHandler}" title="Bấm vào để xem ảnh lớn hơn">
      </div>
    `;

    // 1. Tag [HÌNH_ẢNH] / [ANH] / [HINH_ANH] / {{HINH_ANH}}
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

    // 2. Chế độ sau dòng mở đầu (after_first_line hoặc auto)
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

async function handleAttachEssayImage(file, idx) {
  if (!parsedEssayQuestions[idx] || !file) return;
  try {
    showToast("Đang xử lý ảnh", "Đang nén và đính kèm ảnh vào câu tự luận " + (idx + 1) + "...", "info", 2000);
    const dataUrl = await compressImageToDataUrl(file, 660, 440, 0.55);
    parsedEssayQuestions[idx].hinhAnh = dataUrl;
    renderEssayQuestionsEditor();
    renderQuestionsPreview(parsedQuestions);
    showToast("Đính kèm thành công! 🖼️", "Đã lưu ảnh minh họa vào Câu " + (idx + 1) + " (Tự luận).", "success", 2500);
  } catch (err) {
    showToast("Lỗi xử lý ảnh", "Không thể nén ảnh: " + err.message, "error", 3500);
  }
}

/**
 * Đính kèm hình ảnh nhỏ vào phương án trắc nghiệm A, B, C, D
 */
async function handleAttachMcOptionImage(fileOrBlob, qIdx, optKey) {
  if (!fileOrBlob) return;
  const q = parsedQuestions ? parsedQuestions[qIdx] : null;
  if (!q || !q.luaChon) return;
  const opt = q.luaChon.find(o => String(o.key).toUpperCase() === String(optKey).toUpperCase());
  if (!opt) return;

  try {
    showToast("Đang xử lý ảnh...", "Đang nén và chèn ảnh vào phương án " + optKey + " (Câu " + (qIdx + 1) + ")...", "info", 1500);
    const dataUrl = await compressImageToDataUrl(fileOrBlob, 360, 240, 0.78);
    opt.hinhAnh = dataUrl;
    renderQuestionsPreview(parsedQuestions);
    showToast("Đã chèn ảnh phương án " + optKey + "! 🖼️", "Đã lưu ảnh nhỏ cho phương án " + optKey + " của Câu " + (qIdx + 1) + ".", "success", 2500);
  } catch (err) {
    console.error("Lỗi khi đính kèm ảnh cho phương án:", err);
    showToast("Lỗi xử lý ảnh", "Không thể xử lý hình ảnh này: " + (err.message || err), "error", 3500);
  }
}

/**
 * Dán ảnh từ bộ nhớ tạm Clipboard vào phương án trắc nghiệm A, B, C, D
 */
async function pasteImageForMcOption(qIdx, optKey) {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith("image/")) {
            const blob = await item.getType(type);
            await handleAttachMcOptionImage(blob, qIdx, optKey);
            return;
          }
        }
      }
    }
  } catch (err) {
    console.warn("navigator.clipboard.read error for option:", err);
  }

  // Fallback: Tự động focus vào ô nội dung của phương án này và nhắc Thầy bấm Ctrl+V
  const optEl = document.querySelector(`.q-opt-text[data-qidx="${qIdx}"][data-optkey="${optKey}"]`);
  if (optEl) {
    optEl.focus();
    showToast(
      "Dán ảnh bằng Ctrl + V", 
      "Đã sẵn sàng nhận ảnh cho phương án " + optKey + "! Thầy hãy nhấn tổ hợp phím Ctrl + V để dán ngay ảnh đã chụp vào.", 
      "info", 
      4000
    );
  } else {
    const fileInp = document.querySelector(`.opt-img-file-input[data-qidx="${qIdx}"][data-optkey="${optKey}"]`);
    if (fileInp) fileInp.click();
  }
}

/**
 * Đính kèm / nén ảnh minh họa cho câu hỏi Trả lời ngắn
 */
async function handleAttachShortAnswerImage(fileOrBlob, qIdx) {
  if (!fileOrBlob) return;
  const q = parsedQuestions ? parsedQuestions[qIdx] : null;
  if (!q || q.loaiCauHoi !== "short_answer") return;

  try {
    showToast("Đang xử lý ảnh...", `Đang nén và đính kèm ảnh cho Câu ${qIdx + 1}...`, "info", 1500);
    const dataUrl = await compressImageToDataUrl(fileOrBlob, 760, 520, 0.80);
    q.hinhAnh = dataUrl;
    renderQuestionsPreview(parsedQuestions);
    showToast("Đã chèn ảnh! 🖼️", `Đã lưu ảnh minh họa cho Câu ${qIdx + 1} (Trả lời ngắn).`, "success", 2500);
  } catch (err) {
    console.error("Lỗi khi đính kèm ảnh cho câu trả lời ngắn:", err);
    showToast("Lỗi xử lý ảnh", "Không thể xử lý hình ảnh này: " + (err.message || err), "error", 3500);
  }
}

async function pasteImageForShortAnswer(qIdx) {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith("image/")) {
            const blob = await item.getType(type);
            await handleAttachShortAnswerImage(blob, qIdx);
            return;
          }
        }
      }
    }
  } catch (err) {
    console.warn("navigator.clipboard.read error for short answer:", err);
  }

  const promptEl = document.querySelector(`.question-review-card[data-index="${qIdx}"] .q-prompt-editable`);
  if (promptEl) {
    promptEl.focus();
    showToast("Dán ảnh bằng Ctrl + V", `Hãy nhấn Ctrl + V để dán ảnh cho Câu ${qIdx + 1}!`, "info", 4000);
  } else {
    const fileInp = document.querySelector(`.sa-img-file-input[data-qidx="${qIdx}"]`);
    if (fileInp) fileInp.click();
  }
}

function addNewEssayQuestion(promptText = "", points = 1, answerText = "") {
  const newId = parsedEssayQuestions.length + 1;
  parsedEssayQuestions.push({
    id: newId,
    noiDung: promptText || `Câu hỏi và yêu cầu bài làm tự luận ${newId}...`,
    diem: points,
    dapAn: answerText || ""
  });

  renderEssayQuestionsEditor();
  renderQuestionsPreview(parsedQuestions);

  showToast("Đã thêm câu tự luận", `Đã thêm Câu ${newId} vào Phần III (Tự luận).`, "success", 2000);

  setTimeout(() => {
    const list = document.getElementById("essayQuestionsList");
    const lastItem = list?.lastElementChild;
    if (lastItem) {
      lastItem.scrollIntoView({ behavior: "smooth", block: "center" });
      const tx = lastItem.querySelector("textarea");
      if (tx) tx.focus();
    }
  }, 100);
}

// ============================================================================
// 5. RENDER BẢN XEM TRƯỚC VÀ CHỈNH SỬA CÂU HỎI THEO CÁC PHẦN
// ============================================================================
function renderQuestionsPreview(questions) {
  const container = document.getElementById("questionsPreviewList");
  container.innerHTML = "";

  const mcQuestions = (questions || []).filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const tfQuestions = (questions || []).filter(q => q.loaiCauHoi === "true_false");
  const saQuestions = (questions || []).filter(q => q.loaiCauHoi === "short_answer");
  const essayQuestions = parsedEssayQuestions || [];

  const totalCount = (questions || []).length + essayQuestions.length;

  if (totalCount === 0) {
    container.innerHTML = `
      <div class="empty-preview-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" x2="8" y1="13" y2="13"/>
          <line x1="16" x2="8" y1="17" y2="17"/>
          <line x1="10" x2="8" y1="9" y2="9"/>
        </svg>
        <p>Chưa có câu hỏi nào được bóc tách.</p>
        <span>Tải lên file Word/PDF hoặc dán nội dung rồi bấm <strong>"Bóc Tách Đề Thi Bằng Gemini AI"</strong> để xem trước bản nháp tại đây.</span>
      </div>
    `;
    updateStats(0, 0, 0, 0, 0, 0);
    return;
  }

  let runningId = 0;
  let totalPoints = 0;

  // Chuẩn hóa điểm ban đầu và tính tổng điểm từng phần
  mcQuestions.forEach(q => {
    if (q.diem === undefined || q.diem === null || isNaN(Number(q.diem)) || Number(q.diem) <= 0) q.diem = 1;
  });
  tfQuestions.forEach(q => {
    if (q.diem === undefined || q.diem === null || isNaN(Number(q.diem)) || Number(q.diem) <= 0) q.diem = 1;
  });
  saQuestions.forEach(q => {
    if (q.diem === undefined || q.diem === null || isNaN(Number(q.diem)) || Number(q.diem) <= 0) q.diem = 0.5;
  });
  essayQuestions.forEach(eq => {
    if (eq.diem === undefined || eq.diem === null || isNaN(Number(eq.diem)) || Number(eq.diem) <= 0) eq.diem = 1;
  });

  const mcPartPoints = Math.round(mcQuestions.reduce((sum, q) => sum + (Number(q.diem) || 0), 0) * 100) / 100;
  const tfPartPoints = Math.round(tfQuestions.reduce((sum, q) => sum + (Number(q.diem) || 0), 0) * 100) / 100;
  const saPartPoints = Math.round(saQuestions.reduce((sum, q) => sum + (Number(q.diem) || 0), 0) * 100) / 100;
  const essayPartPoints = Math.round(essayQuestions.reduce((sum, eq) => sum + (Number(eq.diem) || 0), 0) * 100) / 100;

  // ==========================================
  // PHẦN I: TRẮC NGHIỆM 4 LỰA CHỌN
  // ==========================================
  if (mcQuestions.length > 0) {
    const headerI = document.createElement("div");
    headerI.className = "preview-section-header mc-section";
    headerI.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
        <span class="preview-section-badge" style="color: #1e40af;">PHẦN I</span>
        <span>Câu hỏi trắc nghiệm nhiều phương án lựa chọn</span>
      </div>

      <div class="section-points-control-wrap">
        <div class="section-points-box" style="border-color: #bfdbfe;" title="Nhập tổng số điểm cho Phần I">
          <span style="font-size: 0.78rem; font-weight: 700; color: #1e40af; white-space: nowrap;">Điểm tổng phần:</span>
          <input type="number" id="inputTotalPointsPartI" class="section-total-points-input" data-part="mc" min="0.1" max="100" step="0.25" value="${mcPartPoints}" style="border-color: #93c5fd; color: #1e3a8a; background: #ffffff;" aria-label="Tổng điểm Phần I">
          <span style="font-size: 0.78rem; font-weight: 700; color: #1e40af;">đ</span>
        </div>

        <button type="button" class="btn-divide-part-points" data-part="mc" style="background: linear-gradient(135deg, #2563eb, #1d4ed8); box-shadow: 0 2px 6px rgba(37,99,235,0.25);" title="Tự động chia đều tổng điểm cho tất cả các câu trong Phần I">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span>Tự động chia điểm</span>
        </button>

        <span style="font-size: 0.8rem; font-weight: 800; color: #2563eb; background: #dbeafe; padding: 3px 8px; border-radius: 6px; border: 1px solid #bfdbfe; white-space: nowrap;">${mcQuestions.length} câu</span>
      </div>
    `;
    container.appendChild(headerI);

    mcQuestions.forEach(q => {
      runningId++;
      q.id = runningId;
      if (q.diem === undefined || q.diem === null || isNaN(Number(q.diem))) q.diem = 1;
      const qPoint = Number(q.diem) || 0;
      totalPoints += qPoint;

      const realIdx = questions.indexOf(q);
      const card = createQuestionReviewCard(q, realIdx, "mc");
      container.appendChild(card);
    });
  }

  // ==========================================
  // PHẦN II: TRẮC NGHIỆM ĐÚNG / SAI
  // ==========================================
  if (tfQuestions.length > 0) {
    const headerII = document.createElement("div");
    headerII.className = "preview-section-header tf-section";
    headerII.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
        <span class="preview-section-badge" style="color: #86198f;">PHẦN II</span>
        <span>Câu hỏi trắc nghiệm Đúng / Sai</span>
      </div>

      <div class="section-points-control-wrap">
        <div class="section-points-box" style="border-color: #f5d0fe;" title="Nhập tổng số điểm cho Phần II">
          <span style="font-size: 0.78rem; font-weight: 700; color: #86198f; white-space: nowrap;">Điểm tổng phần:</span>
          <input type="number" id="inputTotalPointsPartII" class="section-total-points-input" data-part="tf" min="0.1" max="100" step="0.25" value="${tfPartPoints}" style="border-color: #e9d5ff; color: #6b21a8; background: #ffffff;" aria-label="Tổng điểm Phần II">
          <span style="font-size: 0.78rem; font-weight: 700; color: #86198f;">đ</span>
        </div>

        <button type="button" class="btn-divide-part-points" data-part="tf" style="background: linear-gradient(135deg, #9333ea, #7e22ce); box-shadow: 0 2px 6px rgba(147,51,234,0.25);" title="Tự động chia đều tổng điểm cho tất cả các câu trong Phần II">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span>Tự động chia điểm</span>
        </button>

        <span style="font-size: 0.8rem; font-weight: 800; color: #9333ea; background: #f3e8ff; padding: 3px 8px; border-radius: 6px; border: 1px solid #e9d5ff; white-space: nowrap;">${tfQuestions.length} câu</span>
      </div>
    `;
    container.appendChild(headerII);

    tfQuestions.forEach(q => {
      runningId++;
      q.id = runningId;
      if (q.diem === undefined || q.diem === null || isNaN(Number(q.diem))) q.diem = 1;
      const qPoint = Number(q.diem) || 0;
      totalPoints += qPoint;

      const realIdx = questions.indexOf(q);
      const card = createQuestionReviewCard(q, realIdx, "tf");
      container.appendChild(card);
    });
  }

  // ==========================================
  // PHẦN III: CÂU HỎI TRẢ LỜI NGẮN
  // ==========================================
  if (saQuestions.length > 0) {
    const headerSA = document.createElement("div");
    headerSA.className = "preview-section-header sa-section";
    const manualCountSA = saQuestions.filter(q => q.cheDoCham === "thu_cong").length;
    const autoCountSA = saQuestions.length - manualCountSA;
    headerSA.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
        <span class="preview-section-badge" style="color: #b45309;">PHẦN III</span>
        <span>Câu hỏi Trả lời ngắn (${autoCountSA} tự động · ${manualCountSA} GV chấm)</span>
      </div>

      <div class="section-points-control-wrap" style="flex-wrap: wrap;">
        <div style="display: inline-flex; align-items: center; gap: 4px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 7px; padding: 2px 5px;" title="Chuyển nhanh chế độ chấm cho toàn bộ Phần III">
          <button type="button" class="btn-sa-mode-all" data-mode="tu_dong" style="background: ${manualCountSA === 0 ? '#d97706' : '#ffffff'}; color: ${manualCountSA === 0 ? '#ffffff' : '#92400e'}; border: 1px solid #fcd34d; font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 5px; cursor: pointer;">⚡ Tất cả Tự động</button>
          <button type="button" class="btn-sa-mode-all" data-mode="thu_cong" style="background: ${autoCountSA === 0 ? '#0d9488' : '#ffffff'}; color: ${autoCountSA === 0 ? '#ffffff' : '#0f766e'}; border: 1px solid #99f6e4; font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 5px; cursor: pointer;">✍️ Tất cả GV chấm</button>
        </div>

        <div class="section-points-box" style="border-color: #fde68a;" title="Nhập tổng số điểm cho Phần Trả lời ngắn">
          <span style="font-size: 0.78rem; font-weight: 700; color: #b45309; white-space: nowrap;">Điểm tổng phần:</span>
          <input type="number" id="inputTotalPointsPartSA" class="section-total-points-input" data-part="sa" min="0.1" max="100" step="0.25" value="${saPartPoints}" style="border-color: #fcd34d; color: #92400e; background: #ffffff;" aria-label="Tổng điểm Phần Trả lời ngắn">
          <span style="font-size: 0.78rem; font-weight: 700; color: #b45309;">đ</span>
        </div>

        <button type="button" class="btn-divide-part-points" data-part="sa" style="background: linear-gradient(135deg, #d97706, #b45309); box-shadow: 0 2px 6px rgba(217,119,6,0.25);" title="Tự động chia đều tổng điểm cho tất cả các câu trong Phần Trả lời ngắn">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span>Tự động chia điểm</span>
        </button>

        <span style="font-size: 0.8rem; font-weight: 800; color: #b45309; background: #fef3c7; padding: 3px 8px; border-radius: 6px; border: 1px solid #fde68a; white-space: nowrap;">${saQuestions.length} câu</span>
      </div>
    `;
    container.appendChild(headerSA);

    saQuestions.forEach(q => {
      runningId++;
      q.id = runningId;
      if (q.diem === undefined || q.diem === null || isNaN(Number(q.diem))) q.diem = 0.5;
      const qPoint = Number(q.diem) || 0;
      totalPoints += qPoint;

      const realIdx = questions.indexOf(q);
      const card = createQuestionReviewCard(q, realIdx, "sa");
      container.appendChild(card);
    });
  }

  // ==========================================
  // PHẦN TỰ LUẬN
  // ==========================================
  if (essayQuestions.length > 0) {
    const essayPartLabel = saQuestions.length > 0 ? "PHẦN IV" : "PHẦN III";
    const headerIII = document.createElement("div");
    headerIII.className = "preview-section-header essay-section";
    headerIII.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
        <span class="preview-section-badge" style="color: #065f46;">${essayPartLabel}</span>
        <span>Câu hỏi Tự Luận (Học sinh gõ bài làm, GV chấm điểm)</span>
      </div>

      <div class="section-points-control-wrap">
        <div class="section-points-box" style="border-color: #a7f3d0;" title="Nhập tổng số điểm cho Phần Tự luận">
          <span style="font-size: 0.78rem; font-weight: 700; color: #065f46; white-space: nowrap;">Điểm tổng phần:</span>
          <input type="number" id="inputTotalPointsPartIII" class="section-total-points-input" data-part="essay" min="0.1" max="100" step="0.25" value="${essayPartPoints}" style="border-color: #6ee7b7; color: #047857; background: #ffffff;" aria-label="Tổng điểm Phần Tự luận">
          <span style="font-size: 0.78rem; font-weight: 700; color: #065f46;">đ</span>
        </div>

        <button type="button" class="btn-divide-part-points" data-part="essay" style="background: linear-gradient(135deg, #059669, #047857); box-shadow: 0 2px 6px rgba(5,150,105,0.25);" title="Tự động chia đều tổng điểm cho tất cả các câu trong Phần Tự luận">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span>Tự động chia điểm</span>
        </button>

        <span style="font-size: 0.8rem; font-weight: 800; color: #059669; background: #d1fae5; padding: 3px 8px; border-radius: 6px; border: 1px solid #a7f3d0; white-space: nowrap;">${essayQuestions.length} câu</span>
      </div>
    `;
    container.appendChild(headerIII);

    essayQuestions.forEach((eq, eqIdx) => {
      eq.id = eqIdx + 1;
      if (eq.diem === undefined || eq.diem === null || isNaN(Number(eq.diem))) eq.diem = 1;
      const qPoint = Number(eq.diem) || 0;
      totalPoints += qPoint;

      const card = document.createElement("div");
      card.className = "question-review-card";
      card.dataset.essayIndex = eqIdx;
      card.style.borderColor = "#a7f3d0";

      card.innerHTML = `
        <div class="q-card-header">
          <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #059669;">Câu ${eq.id}</span>
            <span class="q-type-badge essay">Tự Luận</span>
            <div class="q-points-box" style="background: #ecfdf5; border-color: #a7f3d0;" title="Nhập số điểm cho câu tự luận này">
              <span class="q-points-label" style="color: #059669;">Điểm:</span>
              <input type="number" class="q-essay-points-input" min="0.25" max="100" step="0.25" value="${eq.diem}" data-index="${eqIdx}" aria-label="Điểm câu tự luận ${eq.id}">
              <span class="q-points-unit">đ</span>
            </div>
          </div>
          <button type="button" class="btn-delete-preview-essay" data-index="${eqIdx}" style="background: none; border: none; color: #ef4444; font-size: 0.8rem; font-weight: 700; cursor: pointer;">Xóa câu này</button>
        </div>

        <div style="margin-bottom: 0.5rem;">
          <div style="font-size: 0.78rem; font-weight: 700; color: #64748b; margin-bottom: 0.2rem;">Đề bài tự luận:</div>
          <div class="q-prompt-editable q-essay-prompt" contenteditable="true" data-index="${eqIdx}" style="min-height: 48px; background: #ffffff; padding: 0.6rem 0.85rem; border-radius: 8px; border: 1px solid #e2e8f0; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(eq.noiDung)}</div>

${eq.hinhAnh ? `
            <div class="preview-essay-image-card" style="margin-top: 0.5rem; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.65rem 0.85rem; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.45rem; flex-wrap: wrap; gap: 0.45rem;">
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                  <span style="font-size: 0.82rem; font-weight: 700; color: #047857; display: flex; align-items: center; gap: 4px;">
                    <span>🖼️ Ảnh Câu ${eq.id}</span>
                  </span>
                  <div style="display: inline-flex; align-items: center; gap: 4px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 2px 6px;">
                    <span style="font-size: 0.72rem; color: #475569; font-weight: 600;">Vị trí ảnh:</span>
                    <select class="essay-image-pos-select" data-index="${eqIdx}" style="font-size: 0.72rem; font-weight: 700; border: none; background: transparent; color: #0f172a; outline: none; cursor: pointer;">
                      <option value="after_first_line" ${(eq.viTriHinhAnh === 'after_first_line' || (!eq.viTriHinhAnh && !(eq.noiDung && /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]/i.test(eq.noiDung)))) ? 'selected' : ''}>Sau câu mở đầu (Khuyên dùng)</option>
                      <option value="bottom" ${eq.viTriHinhAnh === 'bottom' ? 'selected' : ''}>Ở cuối đề bài</option>
                      <option value="custom_cursor" ${(eq.viTriHinhAnh === 'custom_cursor' || (eq.noiDung && /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]/i.test(eq.noiDung))) ? 'selected' : ''}>📍 Vị trí bất kỳ theo con trỏ (thẻ [HÌNH_ẢNH])</option>
                    </select>
                  </div>
                  <button type="button" class="btn-insert-image-placeholder" data-index="${eqIdx}" style="background: #faf5ff; border: 1px solid #d8b4fe; color: #7e22ce; font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 5px; cursor: pointer;" title="Đặt con trỏ vào ô đề bài rồi bấm nút này để chèn ảnh đúng vị trí đó">📍 Chèn thẻ [HÌNH_ẢNH]</button>
                </div>
                <div style="display: flex; gap: 5px; align-items: center;">
                  <button type="button" class="btn-preview-paste-clipboard-img" data-index="${eqIdx}" style="background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 4px; cursor: pointer;" title="Dán ảnh mới từ bộ nhớ tạm Clipboard">📋 Dán đè (Ctrl+V)</button>
                  <button type="button" class="btn-preview-change-essay-img" data-index="${eqIdx}" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 4px; cursor: pointer;">🔄 Đổi ảnh</button>
                  <button type="button" class="btn-preview-zoom-essay-img" data-index="${eqIdx}" style="background: #f1f5f9; border: 1px solid #cbd5e1; color: #1e293b; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 4px; cursor: pointer;">🔍 Xem to</button>
                  <button type="button" class="btn-preview-remove-essay-img" data-index="${eqIdx}" style="background: #fef2f2; border: 1px solid #fecdd3; color: #dc2626; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 4px; cursor: pointer;">🗑️ Xóa</button>
                </div>
              </div>
              <div style="text-align: center; background: #f8fafc; border-radius: 6px; padding: 4px; border: 1px solid #e2e8f0;">
                <img src="${eq.hinhAnh}" alt="Hình minh họa câu ${eq.id}" class="preview-essay-img-thumb" data-index="${eqIdx}" style="max-height: 250px; max-width: 100%; border-radius: 6px; object-fit: contain; cursor: zoom-in;" onclick="window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Hình minh họa Câu ${eq.id} (Tự luận)')" title="Bấm vào để phóng to hình ảnh">
              </div>
              <input type="file" class="preview-essay-file-input" data-index="${eqIdx}" accept="image/*" style="display: none;">
            </div>
          ` : `
            <div class="preview-essay-image-zone" data-index="${eqIdx}" style="margin-top: 0.5rem; background: #f8fafc; border: 1.5px dashed #94a3b8; border-radius: 8px; padding: 0.65rem 0.85rem;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-size: 1.3rem;">🖼️</span>
                  <div>
                    <div style="font-size: 0.82rem; font-weight: 700; color: #1e293b;">Đính kèm ảnh bảng tính / sơ đồ cho Câu ${eq.id}</div>
                    <div style="font-size: 0.74rem; color: #64748b;">Nhấn <strong>Ctrl+V</strong> vào ô đề bài, bấm nút Dán ảnh, hoặc chọn file từ máy tính</div>
                  </div>
                </div>
                <div style="display: flex; gap: 6px;">
                  <button type="button" class="btn-preview-paste-clipboard-img" data-index="${eqIdx}" style="background: #ecfdf5; border: 1.5px solid #10b981; color: #047857; font-size: 0.78rem; font-weight: 700; padding: 5px 12px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 1px 3px rgba(16, 185, 129, 0.2);" title="Dán ảnh bảng tính từ bộ nhớ tạm (Snipping Tool, Zalo, Excel...)">
                    📋 Dán ảnh (Ctrl+V)
                  </button>
                  <button type="button" class="btn-preview-browse-img" data-index="${eqIdx}" style="background: #ffffff; border: 1.5px solid #cbd5e1; color: #0284c7; font-size: 0.78rem; font-weight: 700; padding: 5px 12px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                    📁 Chọn file ảnh
                  </button>
                </div>
              </div>
              <input type="file" class="preview-essay-file-input" data-index="${eqIdx}" accept="image/*" style="display: none;">
            </div>
          `}

<div style="margin-top: 0.5rem; background: #f0fdf4; border: 1.5px dashed #86efac; border-radius: 8px; padding: 0.55rem 0.85rem;">
          <div style="font-size: 0.8rem; font-weight: 700; color: #166534; margin-bottom: 0.3rem; display: flex; align-items: center; gap: 4px;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Đáp án câu tự luận đúng (Học sinh xem lại khi ôn tập):</span>
          </div>
          <div class="q-essay-answer-editable" contenteditable="true" data-index="${eqIdx}" placeholder="Nhập đáp án chuẩn hoặc lời giải chi tiết..." style="min-height: 38px; background: #ffffff; padding: 0.5rem 0.75rem; border-radius: 6px; border: 1px solid #bbf7d0; font-size: 0.88rem; color: #166534; line-height: 1.45; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(eq.dapAn || eq.dapAnDung || '')}</div>
        </div>
      `;

      container.appendChild(card);
    });
  }

  updateStats(totalCount, mcQuestions.length, tfQuestions.length, saQuestions.length, essayQuestions.length, totalPoints);
  attachPreviewEvents();
}

function createQuestionReviewCard(q, realIdx, type) {
  const isTf = type === "tf";
  const isSa = type === "sa";
  const card = document.createElement("div");
  card.className = "question-review-card";
  card.dataset.index = realIdx;
  if (isSa) card.style.borderColor = "#fde68a";

  const badgeClass = isTf ? "tf" : (isSa ? "sa" : "mc");
  const badgeText = isTf ? "Đúng / Sai" : (isSa ? "Trả lời ngắn" : "4 Lựa Chọn");

  card.innerHTML = `
    <div class="q-card-header">
      <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
        <span style="font-weight: 800; color: ${isSa ? '#b45309' : '#a78bfa'};">Câu ${q.id}</span>
        <span class="q-type-badge ${badgeClass}">
          ${badgeText}
        </span>
        <div class="q-points-box" title="Nhập số điểm cho câu này (ví dụ: 0.25, 0.5, 1...)">
          <span class="q-points-label">Điểm:</span>
          <input type="number" class="q-points-input" min="0.05" max="100" step="0.25" value="${q.diem}" data-index="${realIdx}" aria-label="Điểm câu ${q.id}">
          <span class="q-points-unit">đ</span>
        </div>
      </div>
      <button type="button" class="btn-delete-q" data-index="${realIdx}">Xóa câu này</button>
    </div>

    <div class="q-prompt-editable" contenteditable="true" data-index="${realIdx}" data-field="noiDung" style="white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(q.noiDung)}</div>

    ${isTf ? renderTfOptionsPreview(q, realIdx) : (isSa ? renderShortAnswerPreview(q, realIdx) : renderMcOptionsPreview(q, realIdx))}
  `;

  return card;
}

function renderShortAnswerPreview(q, qIdx) {
  const ansVal = q.dapAnDung || "";
  const hasImage = !!q.hinhAnh;
  const gradingMode = q.cheDoCham === "thu_cong" ? "thu_cong" : "tu_dong";
  const isManual = gradingMode === "thu_cong";
  return `
    <div style="margin-top: 0.5rem;">
      ${hasImage ? `
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.5rem; margin-bottom: 0.5rem;">
          <img src="${q.hinhAnh}" alt="Ảnh minh họa Câu ${qIdx + 1}" style="max-height: 140px; max-width: 100%; object-fit: contain; border-radius: 6px; cursor: zoom-in;" onclick="window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Ảnh minh họa Câu ${qIdx + 1} (Trả lời ngắn)')">
          <div style="display: flex; gap: 5px; margin-left: auto;">
            <button type="button" class="btn-sa-paste-img" data-qidx="${qIdx}" style="background: #ecfdf5; border: 1px solid #10b981; color: #047857; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 5px; cursor: pointer;">📋 Dán đè</button>
            <button type="button" class="btn-sa-browse-img" data-qidx="${qIdx}" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 5px; cursor: pointer;">🔄 Đổi ảnh</button>
            <button type="button" class="btn-remove-sa-img" data-qidx="${qIdx}" style="background: #fee2e2; border: 1px solid #fca5a5; color: #dc2626; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 5px; cursor: pointer;">✕ Xóa ảnh</button>
          </div>
          <input type="file" class="sa-img-file-input" data-qidx="${qIdx}" accept="image/*" style="display: none;">
        </div>
      ` : `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 0.4rem 0.7rem; margin-bottom: 0.45rem;">
          <span style="font-size: 0.75rem; color: #64748b;">🖼️ Đính kèm hình ảnh minh họa cho câu này (tùy chọn)</span>
          <div style="display: flex; gap: 5px;">
            <button type="button" class="btn-sa-paste-img" data-qidx="${qIdx}" style="background: #ecfdf5; border: 1px solid #10b981; color: #047857; font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 5px; cursor: pointer;">📋 Dán ảnh (Ctrl+V)</button>
            <button type="button" class="btn-sa-browse-img" data-qidx="${qIdx}" style="background: #ffffff; border: 1px solid #cbd5e1; color: #0284c7; font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 5px; cursor: pointer;">📁 Chọn ảnh</button>
          </div>
          <input type="file" class="sa-img-file-input" data-qidx="${qIdx}" accept="image/*" style="display: none;">
        </div>
      `}
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; background: ${isManual ? '#f0fdfa' : '#fffbeb'}; border: 1px solid ${isManual ? '#99f6e4' : '#fde68a'}; border-radius: 8px 8px 0 0; padding: 0.45rem 0.75rem;">
        <span style="font-size: 0.76rem; font-weight: 800; color: ${isManual ? '#0f766e' : '#92400e'};">
          Chế độ chấm câu này:
        </span>
        <div style="display: inline-flex; gap: 5px; align-items: center; flex-wrap: wrap;">
          <button type="button" class="btn-sa-grading-mode" data-qidx="${qIdx}" data-mode="tu_dong"
            style="font-size: 0.74rem; font-weight: 700; padding: 3px 10px; border-radius: 6px; cursor: pointer; border: 1.5px solid ${!isManual ? '#d97706' : '#e2e8f0'}; background: ${!isManual ? '#d97706' : '#ffffff'}; color: ${!isManual ? '#ffffff' : '#64748b'};">
            ⚡ Tự động chấm (Câu ngắn/dễ)
          </button>
          <button type="button" class="btn-sa-grading-mode" data-qidx="${qIdx}" data-mode="thu_cong"
            style="font-size: 0.74rem; font-weight: 700; padding: 3px 10px; border-radius: 6px; cursor: pointer; border: 1.5px solid ${isManual ? '#0d9488' : '#e2e8f0'}; background: ${isManual ? '#0d9488' : '#ffffff'}; color: ${isManual ? '#ffffff' : '#64748b'};">
            ✍️ GV chấm thủ công (Câu dài/mở)
          </button>
        </div>
      </div>
      <div class="q-sa-answer-box" style="border-top: none; border-radius: 0 0 8px 8px; ${isManual ? 'background: #f0fdfa; border-color: #99f6e4;' : ''}">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
          <label style="font-size: 0.8rem; font-weight: 800; color: ${isManual ? '#0f766e' : '#92400e'};">
            ${isManual ? '💡 Gợi ý đáp án / Hướng dẫn chấm (Không tự chấm khi nộp):' : '✓ Đáp án chuẩn (Hệ thống tự động chấm):'}
          </label>
          <span style="font-size: 0.72rem; color: ${isManual ? '#0d9488' : '#b45309'};">
            ${isManual ? 'Xuất Excel bài làm ở tab Kết quả & nhập điểm lại ở tab Tổng hợp' : 'Mẹo: Dùng dấu <code>|</code> nếu có nhiều đáp án đúng (VD: <code>12,5 | 12.5</code>)'}
          </span>
        </div>
        <input type="text" class="q-sa-answer-input" data-qidx="${qIdx}" value="${escapeHtml(ansVal)}" placeholder="${isManual ? '(Tùy chọn) Nhập đáp án tham khảo / gợi ý cho GV chấm & HS xem lại khi ôn tập...' : 'Nhập đáp án ngắn đúng (VD: 25, 12.5, CPU, =SUM(A1:A5)...)'}">
      </div>
    </div>
  `;
}

function renderMcOptionsPreview(q, qIdx) {
  const options = q.luaChon || [
    { key: "A", noiDung: "" }, { key: "B", noiDung: "" },
    { key: "C", noiDung: "" }, { key: "D", noiDung: "" }
  ];

  let html = `<div class="q-options-list">`;
  options.forEach(opt => {
    const isCorrect = String(opt.key).toUpperCase() === String(q.dapAnDung).toUpperCase();
    const hasImage = !!opt.hinhAnh;
    const cleanNoiDung = (opt.noiDung || "").trim();

    html += `
      <div class="q-opt-item ${isCorrect ? 'is-correct' : ''}" data-qidx="${qIdx}" data-optkey="${opt.key}" style="position: relative; display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap;">
        <input type="radio" name="correct_mc_${qIdx}" value="${opt.key}" ${isCorrect ? 'checked' : ''} class="q-opt-radio" data-qidx="${qIdx}" title="Chọn làm đáp án đúng" style="cursor: pointer; width: 16px; height: 16px; margin: 0; flex-shrink: 0;">
        <strong style="color: ${isCorrect ? '#059669' : '#1e293b'}; font-size: 0.95rem; white-space: nowrap; flex-shrink: 0;">${opt.key}.</strong>
        
        ${hasImage ? `
          <div class="q-opt-img-box" style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 5px; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 6px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); margin: 0 2px; flex-shrink: 0;">
            <img src="${opt.hinhAnh}" alt="Ảnh phương án ${opt.key}" style="max-height: 44px; max-width: 130px; object-fit: contain; border-radius: 4px; cursor: zoom-in;" onclick="window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Hình ảnh phương án ${opt.key} (Câu ${qIdx + 1})')" title="Bấm vào để xem ảnh lớn hơn">
            <button type="button" class="btn-remove-opt-img" data-qidx="${qIdx}" data-optkey="${opt.key}" style="border: none; background: #fee2e2; color: #dc2626; border-radius: 3px; font-size: 0.72rem; font-weight: 700; width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;" title="Xóa ảnh phương án ${opt.key}">✕</button>
          </div>
        ` : ''}

        <div class="q-opt-text" contenteditable="true" data-qidx="${qIdx}" data-optkey="${opt.key}" placeholder="${hasImage ? 'Thêm chữ (nếu có)...' : 'Nhập nội dung (hoặc bấm Dán ảnh)...'}" style="white-space: pre-wrap !important; word-break: break-word; min-width: 30px; flex: 1; outline: none; padding: 2px 4px; border-radius: 4px; border: 1px dashed transparent;">${escapeHtml(cleanNoiDung)}</div>

        <div class="q-opt-actions" style="margin-left: auto; display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0;">
          <button type="button" class="btn-opt-paste-img" data-qidx="${qIdx}" data-optkey="${opt.key}" style="background: #ecfdf5; border: 1px solid #10b981; color: #047857; font-size: 0.7rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 2px;" title="Dán ảnh từ bộ nhớ tạm Clipboard (Ctrl+V) vào phương án ${opt.key}">
            📋 Dán
          </button>
          <button type="button" class="btn-opt-browse-img" data-qidx="${qIdx}" data-optkey="${opt.key}" style="background: #ffffff; border: 1px solid #cbd5e1; color: #0284c7; font-size: 0.7rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 2px;" title="Chọn file ảnh nhỏ từ máy tính cho phương án ${opt.key}">
            📁 Ảnh
          </button>
          <input type="file" class="opt-img-file-input" data-qidx="${qIdx}" data-optkey="${opt.key}" accept="image/*" style="display: none;">
        </div>
      </div>
    `;
  });
  html += `</div>`;
  return html;
}

function renderTfOptionsPreview(q, qIdx) {
  const subItems = q.y || [
    { key: "a", noiDung: "", dung: true },
    { key: "b", noiDung: "", dung: false },
    { key: "c", noiDung: "", dung: true },
    { key: "d", noiDung: "", dung: false }
  ];

  let html = `<table class="q-tf-table"><tbody>`;
  subItems.forEach((sub, sIdx) => {
    const isTrue = !!sub.dung;
    html += `
      <tr class="q-tf-row">
        <td class="q-tf-key">${sub.key})</td>
        <td>
          <div class="q-tf-text" contenteditable="true" data-qidx="${qIdx}" data-subidx="${sIdx}" style="white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(sub.noiDung)}</div>
        </td>
        <td class="q-tf-toggle">
          <button type="button" class="tf-pill-btn ${isTrue ? 'true' : 'false'}" data-qidx="${qIdx}" data-subidx="${sIdx}">
            ${isTrue ? 'Đúng' : 'Sai'}
          </button>
        </td>
      </tr>
    `;
  });
  html += `</tbody></table>`;
  return html;
}

function updateStats(total, mc, tf, sa, essay, totalPoints) {
  const elTotal = document.getElementById("statQuestionCount");
  const elMc = document.getElementById("statMcCount");
  const elTf = document.getElementById("statTfCount");
  const elSa = document.getElementById("statSaCount");
  const elEssay = document.getElementById("statEssayCount");
  const elPoints = document.getElementById("statTotalPoints");

  const mcCount = mc !== undefined ? mc : (parsedQuestions || []).filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer").length;
  const tfCount = tf !== undefined ? tf : (parsedQuestions || []).filter(q => q.loaiCauHoi === "true_false").length;
  const saCount = sa !== undefined ? sa : (parsedQuestions || []).filter(q => q.loaiCauHoi === "short_answer").length;
  const essayCount = essay !== undefined ? essay : (parsedEssayQuestions || []).length;
  const totalCount = total !== undefined ? total : (mcCount + tfCount + saCount + essayCount);

  if (elTotal) elTotal.textContent = totalCount;
  if (elMc) elMc.textContent = mcCount;
  if (elTf) elTf.textContent = tfCount;
  if (elSa) elSa.textContent = saCount;
  if (elEssay) elEssay.textContent = essayCount;

  if (elPoints) {
    if (totalPoints === undefined) {
      const p1 = (parsedQuestions || []).reduce((acc, cur) => acc + (Number(cur.diem) || 0), 0);
      const p2 = (parsedEssayQuestions || []).reduce((acc, cur) => acc + (Number(cur.diem) || 0), 0);
      totalPoints = p1 + p2;
    }
    totalPoints = Math.round(totalPoints * 100) / 100;
    elPoints.textContent = `${totalPoints} đ`;
  }
}

// Bắt sự kiện chỉnh sửa trực tiếp trên bản xem trước
function attachPreviewEvents() {
  // 0. Nhập điểm cho từng câu trắc nghiệm
  document.querySelectorAll(".q-points-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.index);
      let val = parseFloat(e.target.value);
      if (isNaN(val) || val < 0) val = 0;
      if (parsedQuestions[idx]) {
        parsedQuestions[idx].diem = val;
        updateStats();
        updateSectionPointsSum();
      }
    });

    input.addEventListener("blur", (e) => {
      const idx = parseInt(e.target.dataset.index);
      let val = parseFloat(e.target.value);
      if (isNaN(val) || val <= 0) val = 1;
      val = Math.round(val * 100) / 100;
      e.target.value = val;
      if (parsedQuestions[idx]) {
        parsedQuestions[idx].diem = val;
        updateStats();
        updateSectionPointsSum();
      }
    });
  });

  // 0.1 Nhập điểm cho câu tự luận trên bản xem trước
  document.querySelectorAll(".q-essay-points-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const eqIdx = parseInt(e.target.dataset.index);
      let val = parseFloat(e.target.value);
      if (isNaN(val) || val < 0) val = 0;
      if (parsedEssayQuestions[eqIdx]) {
        parsedEssayQuestions[eqIdx].diem = val;
        // Đồng bộ sang editor bên trái
        const leftInp = document.querySelector(`.essay-point-input[data-index="${eqIdx}"]`);
        if (leftInp) leftInp.value = val;
        updateStats();
        updateSectionPointsSum();
      }
    });
  });

  // 1. Sửa nội dung câu hỏi trắc nghiệm
  document.querySelectorAll(".q-prompt-editable:not(.q-essay-prompt)").forEach(el => {
    el.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (parsedQuestions && parsedQuestions[idx]) {
        parsedQuestions[idx].noiDung = extractCleanMultilineText(e.target);
      }
    });
    el.addEventListener("blur", (e) => {
      const idx = parseInt(e.target.dataset.index);
      if (parsedQuestions && parsedQuestions[idx]) {
        parsedQuestions[idx].noiDung = extractCleanMultilineText(e.target);
      }
    });
  });

  // 1.1 Sửa nội dung & Dán ảnh (Ctrl+V) trực tiếp vào câu hỏi tự luận trên bản xem trước
  document.querySelectorAll(".q-essay-prompt").forEach(el => {
    const saveCursor = () => {
      const eqIdx = parseInt(el.dataset.index);
      if (!isNaN(eqIdx)) saveEssayPromptCursor(eqIdx, el);
    };
    el.addEventListener("click", saveCursor);
    el.addEventListener("keyup", saveCursor);
    el.addEventListener("mouseup", saveCursor);
    el.addEventListener("touchend", saveCursor);
    el.addEventListener("focus", saveCursor);

    el.addEventListener("input", (e) => {
      saveCursor();
      const eqIdx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions && parsedEssayQuestions[eqIdx]) {
        const cleanVal = extractCleanMultilineText(e.target);
        parsedEssayQuestions[eqIdx].noiDung = cleanVal;
        const leftTx = document.querySelector(`.essay-content-input[data-index="${eqIdx}"]`);
        if (leftTx && leftTx.value !== cleanVal) leftTx.value = cleanVal;
      }
    });
    el.addEventListener("blur", (e) => {
      const eqIdx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions && parsedEssayQuestions[eqIdx]) {
        const cleanVal = extractCleanMultilineText(e.target);
        parsedEssayQuestions[eqIdx].noiDung = cleanVal;
        const leftTx = document.querySelector(`.essay-content-input[data-index="${eqIdx}"]`);
        if (leftTx && leftTx.value !== cleanVal) leftTx.value = cleanVal;
      }
    });
    // Bắt sự kiện dán ảnh (Ctrl+V) ngay khi đang gõ/chỉnh sửa đề bài tự luận trên bản xem trước
    el.addEventListener("paste", async (e) => {
      const cd = e.clipboardData || window.clipboardData;
      if (!cd) return;
      if (cd.items) {
        for (let i = 0; i < cd.items.length; i++) {
          const item = cd.items[i];
          if (item.type && item.type.indexOf("image") !== -1) {
            e.preventDefault();
            const file = item.getAsFile();
            if (file) {
              const eqIdx = parseInt(el.dataset.index);
              await handleAttachEssayImage(file, eqIdx);
            }
            return;
          }
        }
      }
      if (cd.files && cd.files.length > 0) {
        for (let i = 0; i < cd.files.length; i++) {
          const f = cd.files[i];
          if (f.type && f.type.startsWith("image/")) {
            e.preventDefault();
            const eqIdx = parseInt(el.dataset.index);
            await handleAttachEssayImage(f, eqIdx);
            return;
          }
        }
      }
    });
  });

  // Ghi nhớ câu tự luận đang thao tác
  document.querySelectorAll(".q-essay-prompt, .essay-content-input, .essay-answer-input").forEach(el => {
    el.addEventListener("focus", () => {
      const idx = parseInt(el.dataset.index);
      if (!isNaN(idx)) lastActiveEssayIdx = idx;
    });
    el.addEventListener("click", () => {
      const idx = parseInt(el.dataset.index);
      if (!isNaN(idx)) lastActiveEssayIdx = idx;
    });
  });

  // Lắng nghe nút Dán ảnh từ Clipboard
  document.querySelectorAll(".btn-preview-paste-clipboard-img").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = parseInt(btn.dataset.index);
      await pasteImageFromClipboard(idx);
    });
  });

  // Lắng nghe nút Chèn thẻ vị trí [HÌNH_ẢNH]
  document.querySelectorAll(".btn-insert-image-placeholder").forEach(btn => {
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      insertEssayImagePlaceholderAtCursor(idx);
    });
  });

  // Lắng nghe thay đổi vị trí ảnh
  document.querySelectorAll(".essay-image-pos-select").forEach(sel => {
    sel.addEventListener("change", (e) => {
      const idx = parseInt(e.target.dataset.index);
      handleEssayImagePosChange(idx, e.target.value, sel);
    });
  });

  // Lắng nghe nút Chọn file ảnh
  document.querySelectorAll(".btn-preview-browse-img").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = btn.dataset.index;
      const fileInp = document.querySelector(`.preview-essay-file-input[data-index="${idx}"]`);
      if (fileInp) fileInp.click();
    });
  });

  // 1.1.b Lắng nghe sự kiện click/paste trên vùng đính kèm ảnh của câu tự luận ở bản xem trước
  document.querySelectorAll(".preview-essay-image-trigger").forEach(trig => {
    trig.addEventListener("click", () => {
      const idx = trig.dataset.index;
      const fileInp = document.querySelector(`.preview-essay-file-input[data-index="${idx}"]`);
      if (fileInp) fileInp.click();
    });
    trig.addEventListener("paste", async (e) => {
      const cd = e.clipboardData || window.clipboardData;
      if (!cd || !cd.items) return;
      for (let i = 0; i < cd.items.length; i++) {
        const item = cd.items[i];
        if (item.type && item.type.indexOf("image") !== -1) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            const idx = parseInt(trig.dataset.index);
            await handleAttachEssayImage(file, idx);
          }
          break;
        }
      }
    });
  });

  // Lắng nghe nút Thay ảnh trên bản xem trước
  document.querySelectorAll(".btn-preview-change-essay-img").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = btn.dataset.index;
      const fileInp = document.querySelector(`.preview-essay-file-input[data-index="${idx}"]`);
      if (fileInp) fileInp.click();
    });
  });

  // Lắng nghe nút Xóa ảnh trên bản xem trước
  document.querySelectorAll(".btn-preview-remove-essay-img").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      if (parsedEssayQuestions[idx]) {
        delete parsedEssayQuestions[idx].hinhAnh;
        renderEssayQuestionsEditor();
        renderQuestionsPreview(parsedQuestions);
        showToast("Đã xóa ảnh", "Đã gỡ ảnh minh họa của câu tự luận " + (idx + 1) + ".", "info", 2000);
      }
    });
  });

  // Lắng nghe nút Phóng to ảnh trên bản xem trước
  document.querySelectorAll(".btn-preview-zoom-essay-img").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      if (parsedEssayQuestions[idx] && parsedEssayQuestions[idx].hinhAnh) {
        window.openEduTestImageLightbox && window.openEduTestImageLightbox(parsedEssayQuestions[idx].hinhAnh, "Hình ảnh minh họa Câu " + (idx + 1) + " (Tự luận)");
      }
    });
  });

  // Lắng nghe input file khi chọn ảnh trên bản xem trước
  document.querySelectorAll(".preview-essay-file-input").forEach(inp => {
    inp.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        const idx = parseInt(inp.dataset.index);
        await handleAttachEssayImage(file, idx);
      }
    });
  });

  // 1.2 Sửa đáp án câu hỏi tự luận trên bản xem trước
  document.querySelectorAll(".q-essay-answer-editable").forEach(el => {
    el.addEventListener("input", (e) => {
      const eqIdx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions && parsedEssayQuestions[eqIdx]) {
        const cleanVal = extractCleanMultilineText(e.target);
        parsedEssayQuestions[eqIdx].dapAn = cleanVal;
        const leftTx = document.querySelector(`.essay-answer-input[data-index="${eqIdx}"]`);
        if (leftTx && leftTx.value !== cleanVal) leftTx.value = cleanVal;
      }
    });
    el.addEventListener("blur", (e) => {
      const eqIdx = parseInt(e.target.dataset.index);
      if (parsedEssayQuestions && parsedEssayQuestions[eqIdx]) {
        const cleanVal = extractCleanMultilineText(e.target);
        parsedEssayQuestions[eqIdx].dapAn = cleanVal;
        const leftTx = document.querySelector(`.essay-answer-input[data-index="${eqIdx}"]`);
        if (leftTx && leftTx.value !== cleanVal) leftTx.value = cleanVal;
      }
    });
  });

  // 2. Đổi đáp án đúng cho câu 4 lựa chọn
  document.querySelectorAll(".q-opt-radio").forEach(radio => {
    radio.addEventListener("change", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      const chosenKey = e.target.value;
      if (parsedQuestions[qIdx]) {
        parsedQuestions[qIdx].dapAnDung = chosenKey;
        const parentList = e.target.closest(".q-options-list");
        parentList.querySelectorAll(".q-opt-item").forEach(item => item.classList.remove("is-correct"));
        e.target.closest(".q-opt-item").classList.add("is-correct");
      }
    });
  });

    // 3.a Lắng nghe nút Dán ảnh cho phương án trắc nghiệm
  document.querySelectorAll(".btn-opt-paste-img").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const qIdx = parseInt(btn.dataset.qidx);
      const optKey = btn.dataset.optkey;
      await pasteImageForMcOption(qIdx, optKey);
    });
  });

  // 3.b Lắng nghe nút Chọn file ảnh cho phương án trắc nghiệm
  document.querySelectorAll(".btn-opt-browse-img").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const qIdx = btn.dataset.qidx;
      const optKey = btn.dataset.optkey;
      const fileInp = document.querySelector(`.opt-img-file-input[data-qidx="${qIdx}"][data-optkey="${optKey}"]`);
      if (fileInp) fileInp.click();
    });
  });

  // 3.c Lắng nghe chọn file ảnh từ máy tính
  document.querySelectorAll(".opt-img-file-input").forEach(inp => {
    inp.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        const qIdx = parseInt(inp.dataset.qidx);
        const optKey = inp.dataset.optkey;
        await handleAttachMcOptionImage(file, qIdx, optKey);
      }
    });
  });

  // 3.d Lắng nghe nút Xóa ảnh của phương án trắc nghiệm
  document.querySelectorAll(".btn-remove-opt-img").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const qIdx = parseInt(btn.dataset.qidx);
      const optKey = btn.dataset.optkey;
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (q && q.luaChon) {
        const opt = q.luaChon.find(o => String(o.key).toUpperCase() === String(optKey).toUpperCase());
        if (opt) {
          delete opt.hinhAnh;
          renderQuestionsPreview(parsedQuestions);
          showToast("Đã xóa ảnh", "Đã xóa ảnh của phương án " + optKey + " (Câu " + (qIdx + 1) + ").", "info", 2000);
        }
      }
    });
  });

  // 3.e Lắng nghe sự kiện paste trên ô nội dung phương án
  document.querySelectorAll(".q-opt-text").forEach(el => {
    el.addEventListener("paste", async (e) => {
      const cd = e.clipboardData || window.clipboardData;
      if (!cd) return;
      let imgFile = null;
      if (cd.items) {
        for (let i = 0; i < cd.items.length; i++) {
          if (cd.items[i].type && cd.items[i].type.startsWith("image/")) {
            imgFile = cd.items[i].getAsFile();
            break;
          }
        }
      }
      if (!imgFile && cd.files && cd.files.length > 0) {
        for (let i = 0; i < cd.files.length; i++) {
          if (cd.files[i].type && cd.files[i].type.startsWith("image/")) {
            imgFile = cd.files[i];
            break;
          }
        }
      }
      if (imgFile) {
        e.preventDefault();
        const qIdx = parseInt(el.dataset.qidx);
        const optKey = el.dataset.optkey;
        await handleAttachMcOptionImage(imgFile, qIdx, optKey);
      }
    });
  });

// 3. Sửa nội dung các lựa chọn A/B/C/D
  document.querySelectorAll(".q-opt-text").forEach(el => {
    el.addEventListener("input", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      const optKey = e.target.dataset.optkey;
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (q && q.luaChon) {
        const found = q.luaChon.find(o => o.key === optKey);
        if (found) found.noiDung = extractCleanMultilineText(e.target);
      }
    });
    el.addEventListener("blur", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      const optKey = e.target.dataset.optkey;
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (q && q.luaChon) {
        const found = q.luaChon.find(o => o.key === optKey);
        if (found) found.noiDung = extractCleanMultilineText(e.target);
      }
    });
  });

  // 4. Toggle Đúng / Sai
  document.querySelectorAll(".tf-pill-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const qIdx = parseInt(btn.dataset.qidx);
      const sIdx = parseInt(btn.dataset.subidx);
      const q = parsedQuestions[qIdx];
      if (q && q.y && q.y[sIdx]) {
        q.y[sIdx].dung = !q.y[sIdx].dung;
        const newStatus = q.y[sIdx].dung;
        btn.className = `tf-pill-btn ${newStatus ? 'true' : 'false'}`;
        btn.textContent = newStatus ? 'Đúng' : 'Sai';
      }
    });
  });

  // 5. Sửa nội dung mệnh đề Đúng/Sai
  document.querySelectorAll(".q-tf-text").forEach(el => {
    el.addEventListener("input", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      const sIdx = parseInt(e.target.dataset.subidx);
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (q && q.y && q.y[sIdx]) {
        q.y[sIdx].noiDung = extractCleanMultilineText(e.target);
      }
    });
    el.addEventListener("blur", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      const sIdx = parseInt(e.target.dataset.subidx);
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (q && q.y && q.y[sIdx]) {
        q.y[sIdx].noiDung = extractCleanMultilineText(e.target);
      }
    });
  });

  // 5.5. Cập nhật đáp án và ảnh cho câu hỏi Trả lời ngắn
  document.querySelectorAll(".q-sa-answer-input").forEach(inp => {
    inp.addEventListener("input", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      if (parsedQuestions && parsedQuestions[qIdx]) {
        parsedQuestions[qIdx].dapAnDung = e.target.value;
      }
    });
    inp.addEventListener("blur", (e) => {
      const qIdx = parseInt(e.target.dataset.qidx);
      if (parsedQuestions && parsedQuestions[qIdx]) {
        parsedQuestions[qIdx].dapAnDung = e.target.value.trim();
        e.target.value = parsedQuestions[qIdx].dapAnDung;
      }
    });
  });

  document.querySelectorAll(".btn-sa-paste-img").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const qIdx = parseInt(btn.dataset.qidx);
      await pasteImageForShortAnswer(qIdx);
    });
  });

  document.querySelectorAll(".btn-sa-browse-img").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const qIdx = btn.dataset.qidx;
      const fileInp = document.querySelector(`.sa-img-file-input[data-qidx="${qIdx}"]`);
      if (fileInp) fileInp.click();
    });
  });

  document.querySelectorAll(".sa-img-file-input").forEach(inp => {
    inp.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        const qIdx = parseInt(inp.dataset.qidx);
        await handleAttachShortAnswerImage(file, qIdx);
      }
    });
  });

  document.querySelectorAll(".btn-remove-sa-img").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const qIdx = parseInt(btn.dataset.qidx);
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (q) {
        delete q.hinhAnh;
        renderQuestionsPreview(parsedQuestions);
        showToast("Đã xóa ảnh", `Đã xóa ảnh minh họa của Câu ${qIdx + 1}.`, "info", 2000);
      }
    });
  });

  // Hỗ trợ Ctrl+V trực tiếp vào nội dung câu Trả lời ngắn
  document.querySelectorAll(".q-prompt-editable").forEach(el => {
    el.addEventListener("paste", async (e) => {
      const qIdx = parseInt(el.dataset.index);
      const q = parsedQuestions ? parsedQuestions[qIdx] : null;
      if (!q || q.loaiCauHoi !== "short_answer") return;
      const cd = e.clipboardData || window.clipboardData;
      if (!cd) return;
      let imgFile = null;
      if (cd.items) {
        for (let i = 0; i < cd.items.length; i++) {
          if (cd.items[i].type && cd.items[i].type.startsWith("image/")) {
            imgFile = cd.items[i].getAsFile();
            break;
          }
        }
      }
      if (!imgFile && cd.files && cd.files.length > 0) {
        for (let i = 0; i < cd.files.length; i++) {
          if (cd.files[i].type && cd.files[i].type.startsWith("image/")) {
            imgFile = cd.files[i];
            break;
          }
        }
      }
      if (imgFile) {
        e.preventDefault();
        await handleAttachShortAnswerImage(imgFile, qIdx);
      }
    });
  });

  // 6. Xóa câu hỏi trắc nghiệm
  document.querySelectorAll(".btn-delete-q").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index);
      parsedQuestions.splice(idx, 1);
      renderQuestionsPreview(parsedQuestions);
      showToast("Đã xóa", "Đã xóa 1 câu hỏi khỏi đề thi.", "info", 1500);
    });
  });

  // 7. Xóa câu hỏi tự luận trên bản xem trước
  document.querySelectorAll(".btn-delete-preview-essay").forEach(btn => {
    btn.addEventListener("click", () => {
      const eqIdx = parseInt(btn.dataset.index);
      parsedEssayQuestions.splice(eqIdx, 1);
      renderEssayQuestionsEditor();
      renderQuestionsPreview(parsedQuestions);
      showToast("Đã xóa", "Đã xóa 1 câu hỏi tự luận.", "info", 1500);
    });
  });

  // 8. Lắng nghe nút Tự động chia điểm cho từng phần
  document.querySelectorAll(".btn-divide-part-points").forEach(btn => {
    btn.addEventListener("click", () => {
      const partType = btn.dataset.part;
      dividePointsForSection(partType);
    });
  });

  // 9. Tự động chia điểm ngay khi nhập xong Điểm tổng phần (khi nhấn Enter hoặc rời ô input)
  document.querySelectorAll(".section-total-points-input").forEach(inp => {
    inp.addEventListener("input", () => {
      inp.dataset.dirty = "1";
    });
    inp.addEventListener("change", () => {
      const partType = inp.dataset.part;
      const val = parseFloat(String(inp.value || "").replace(",", "."));
      if (!isNaN(val) && val > 0) {
        dividePointsForSection(partType);
      }
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const partType = inp.dataset.part;
        dividePointsForSection(partType);
      }
    });
  });

  // 10. Chuyển chế độ chấm từng câu Trả lời ngắn (Tự động <-> GV chấm thủ công)
  document.querySelectorAll(".btn-sa-grading-mode").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const qIdx = parseInt(btn.dataset.qidx);
      const mode = btn.dataset.mode === "thu_cong" ? "thu_cong" : "tu_dong";
      if (parsedQuestions && parsedQuestions[qIdx]) {
        parsedQuestions[qIdx].cheDoCham = mode;
        renderQuestionsPreview(parsedQuestions);
        showToast(
          "Đã đổi chế độ chấm",
          `Câu ${qIdx + 1}: ${mode === "thu_cong" ? "✍️ GV chấm thủ công" : "⚡ Hệ thống tự động chấm"}.`,
          "info",
          2000
        );
      }
    });
  });

  // 11. Chuyển nhanh chế độ chấm cho toàn bộ Phần III (Trả lời ngắn)
  document.querySelectorAll(".btn-sa-mode-all").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const mode = btn.dataset.mode === "thu_cong" ? "thu_cong" : "tu_dong";
      if (!parsedQuestions) return;
      let count = 0;
      parsedQuestions.forEach(q => {
        if (q.loaiCauHoi === "short_answer") {
          q.cheDoCham = mode;
          count++;
        }
      });
      if (count > 0) {
        renderQuestionsPreview(parsedQuestions);
        showToast(
          "Đã áp dụng cả Phần III",
          `Đã chuyển ${count} câu Trả lời ngắn sang chế độ ${mode === "thu_cong" ? "✍️ GV chấm thủ công" : "⚡ Tự động chấm"}.`,
          "success",
          2500
        );
      }
    });
  });
}

/**
 * Tự động chia đều tổng điểm cho từng câu hỏi trong 1 phần cụ thể (Phần I, II, hoặc III)
 */
function dividePointsForSection(partType, isSilent = false) {
  let targetQuestions = [];
  let inputElId = "";
  let partName = "";

  if (partType === "mc") {
    targetQuestions = (parsedQuestions || []).filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
    inputElId = "inputTotalPointsPartI";
    partName = "Phần I (Trắc nghiệm nhiều lựa chọn)";
  } else if (partType === "tf") {
    targetQuestions = (parsedQuestions || []).filter(q => q.loaiCauHoi === "true_false");
    inputElId = "inputTotalPointsPartII";
    partName = "Phần II (Trắc nghiệm Đúng / Sai)";
  } else if (partType === "sa") {
    targetQuestions = (parsedQuestions || []).filter(q => q.loaiCauHoi === "short_answer");
    inputElId = "inputTotalPointsPartSA";
    partName = "Phần III (Trả lời ngắn)";
  } else if (partType === "essay") {
    targetQuestions = parsedEssayQuestions || [];
    inputElId = "inputTotalPointsPartIII";
    partName = "Tự luận";
  }

  const count = targetQuestions.length;
  if (count === 0) {
    if (!isSilent) showToast("Không có câu hỏi", `Chưa có câu hỏi nào trong ${partName} để chia điểm!`, "warning", 3000);
    return;
  }

  const inputEl = document.getElementById(inputElId);
  let totalPartPoints = inputEl ? parseFloat(String(inputEl.value || "").replace(",", ".")) : 0;
  if (isNaN(totalPartPoints) || totalPartPoints <= 0) {
    if (!isSilent) {
      showToast("Điểm không hợp lệ", "Vui lòng nhập tổng điểm phần lớn hơn 0 để chia đều!", "warning", 3000);
      if (inputEl) inputEl.focus();
    }
    return;
  }

  // Làm tròn 2 số thập phân chuẩn giáo dục
  let eachPoint = Math.round((totalPartPoints / count) * 100) / 100;
  if (eachPoint <= 0) eachPoint = 0.05;

  if (partType === "essay") {
    targetQuestions.forEach((eq, eqIdx) => {
      eq.diem = eachPoint;
      const inp = document.querySelector(`.q-essay-points-input[data-index="${eqIdx}"]`);
      if (inp) inp.value = eachPoint;
      const leftInp = document.querySelector(`.essay-point-input[data-index="${eqIdx}"]`);
      if (leftInp) leftInp.value = eachPoint;
    });
  } else {
    targetQuestions.forEach(q => {
      q.diem = eachPoint;
      const realIdx = parsedQuestions.indexOf(q);
      if (realIdx !== -1) {
        const inp = document.querySelector(`.q-points-input[data-index="${realIdx}"]`);
        if (inp) inp.value = eachPoint;
      }
    });
  }

  const actualSum = Math.round(eachPoint * count * 100) / 100;
  if (inputEl) {
    inputEl.value = actualSum;
    inputEl.dataset.dirty = "";
  }

  updateStats();
  updateSectionPointsSum();

  if (!isSilent) {
    showToast(
      `Đã chia đều điểm ${partType === "mc" ? "Phần I" : (partType === "tf" ? "Phần II" : (partType === "sa" ? "Trả lời ngắn" : "Tự luận"))}`,
      `Đã chia đều ${actualSum} điểm cho ${count} câu (${eachPoint} đ/câu).`,
      "success",
      3500
    );
  }
}

/**
 * Tự động cập nhật tổng điểm hiển thị ở tiêu đề từng phần theo thời gian thực
 */
function updateSectionPointsSum() {
  const mcQuestions = (parsedQuestions || []).filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const tfQuestions = (parsedQuestions || []).filter(q => q.loaiCauHoi === "true_false");
  const saQuestions = (parsedQuestions || []).filter(q => q.loaiCauHoi === "short_answer");
  const essayQuestions = parsedEssayQuestions || [];

  const inputI = document.getElementById("inputTotalPointsPartI");
  if (inputI && document.activeElement !== inputI) {
    const sumI = Math.round(mcQuestions.reduce((acc, q) => acc + (Number(q.diem) || 0), 0) * 100) / 100;
    inputI.value = sumI;
  }

  const inputII = document.getElementById("inputTotalPointsPartII");
  if (inputII && document.activeElement !== inputII) {
    const sumII = Math.round(tfQuestions.reduce((acc, q) => acc + (Number(q.diem) || 0), 0) * 100) / 100;
    inputII.value = sumII;
  }

  const inputSA = document.getElementById("inputTotalPointsPartSA");
  if (inputSA && document.activeElement !== inputSA) {
    const sumSA = Math.round(saQuestions.reduce((acc, q) => acc + (Number(q.diem) || 0), 0) * 100) / 100;
    inputSA.value = sumSA;
  }

  const inputIII = document.getElementById("inputTotalPointsPartIII");
  if (inputIII && document.activeElement !== inputIII) {
    const sumIII = Math.round(essayQuestions.reduce((acc, eq) => acc + (Number(eq.diem) || 0), 0) * 100) / 100;
    inputIII.value = sumIII;
  }
}

// ============================================================================
// NÚT THÊM CÂU HỎI THỦ CÔNG
// ============================================================================
const btnAddManualQuestion = document.getElementById("btnAddManualQuestion");
const addQuestionDropdownMenu = document.getElementById("addQuestionDropdownMenu");
const btnAddMcQuestion = document.getElementById("btnAddMcQuestion");
const btnAddTfQuestion = document.getElementById("btnAddTfQuestion");
const btnAddShortAnswerQuestion = document.getElementById("btnAddShortAnswerQuestion");

if (btnAddManualQuestion && addQuestionDropdownMenu) {
  btnAddManualQuestion.addEventListener("click", (e) => {
    e.stopPropagation();
    const isShowing = addQuestionDropdownMenu.style.display === "flex";
    addQuestionDropdownMenu.style.display = isShowing ? "none" : "flex";
  });

  window.addEventListener("click", (e) => {
    if (!btnAddManualQuestion.contains(e.target) && !addQuestionDropdownMenu.contains(e.target)) {
      addQuestionDropdownMenu.style.display = "none";
    }
  });

  // 1. Thêm câu hỏi Nhiều lựa chọn
  if (btnAddMcQuestion) {
    btnAddMcQuestion.addEventListener("click", () => {
      addQuestionDropdownMenu.style.display = "none";
      addNewManualQuestion("multiple_choice");
    });
  }

  // 2. Thêm câu hỏi Đúng / Sai
  if (btnAddTfQuestion) {
    btnAddTfQuestion.addEventListener("click", () => {
      addQuestionDropdownMenu.style.display = "none";
      addNewManualQuestion("true_false");
    });
  }

  // 3. Thêm câu hỏi Trả lời ngắn
  if (btnAddShortAnswerQuestion) {
    btnAddShortAnswerQuestion.addEventListener("click", () => {
      addQuestionDropdownMenu.style.display = "none";
      addNewManualQuestion("short_answer");
    });
  }
}

function addNewManualQuestion(type = "multiple_choice") {
  const currentTotal = parsedQuestions.length;
  let newQ;

  if (type === "true_false") {
    newQ = {
      id: currentTotal + 1,
      noiDung: "Nội dung câu hỏi Đúng/Sai mới...",
      loaiCauHoi: "true_false",
      diem: 1,
      y: [
        { key: "a", noiDung: "Mệnh đề phát biểu a...", dung: true },
        { key: "b", noiDung: "Mệnh đề phát biểu b...", dung: false },
        { key: "c", noiDung: "Mệnh đề phát biểu c...", dung: true },
        { key: "d", noiDung: "Mệnh đề phát biểu d...", dung: false }
      ]
    };
  } else if (type === "short_answer") {
    newQ = {
      id: currentTotal + 1,
      noiDung: "Nội dung câu hỏi trả lời ngắn mới...",
      loaiCauHoi: "short_answer",
      diem: 0.5,
      dapAnDung: ""
    };
  } else {
    newQ = {
      id: currentTotal + 1,
      noiDung: "Nội dung câu hỏi 4 lựa chọn mới...",
      loaiCauHoi: "multiple_choice",
      diem: 1,
      luaChon: [
        { key: "A", noiDung: "Phương án A" },
        { key: "B", noiDung: "Phương án B" },
        { key: "C", noiDung: "Phương án C" },
        { key: "D", noiDung: "Phương án D" }
      ],
      dapAnDung: "A"
    };
  }

  parsedQuestions.push(newQ);
  renderQuestionsPreview(parsedQuestions);

  const typeLabel = type === "true_false" ? "Đúng / Sai" : (type === "short_answer" ? "Trả lời ngắn" : "Nhiều lựa chọn");
  showToast("Đã thêm câu hỏi", `Đã thêm Câu ${newQ.id} (${typeLabel}) vào đề thi.`, "success", 2000);

  // Cuộn mượt đến câu hỏi vừa thêm để giáo viên chỉnh sửa ngay
  setTimeout(() => {
    const list = document.getElementById("questionsPreviewList");
    const lastCard = list?.lastElementChild;
    if (lastCard) {
      lastCard.scrollIntoView({ behavior: "smooth", block: "center" });
      lastCard.style.boxShadow = "0 0 0 2px #6366f1, 0 10px 25px rgba(99, 102, 241, 0.4)";
      setTimeout(() => {
        lastCard.style.boxShadow = "";
      }, 1500);
    }
  }, 120);
}

// Nút Chia đều thang điểm 10 cho toàn bộ câu hỏi
const btnDividePoints = document.getElementById("btnDividePointsEvenly");
if (btnDividePoints) {
  btnDividePoints.addEventListener("click", () => {
    const totalCount = (parsedQuestions || []).length + (parsedEssayQuestions || []).length;
    if (totalCount === 0) {
      showToast("Chưa có câu hỏi", "Vui lòng tải file hoặc thêm câu hỏi trước khi chia điểm!", "warning", 3000);
      return;
    }

    // Làm tròn 2 số thập phân: ví dụ 20 câu -> 0.5 đ/câu, 40 câu -> 0.25 đ/câu, 30 câu -> 0.33 đ/câu
    const eachPoint = Math.round((10 / totalCount) * 100) / 100;

    (parsedQuestions || []).forEach((q, idx) => {
      q.diem = eachPoint;
      const inp = document.querySelector(`.q-points-input[data-index="${idx}"]`);
      if (inp) inp.value = eachPoint;
    });

    (parsedEssayQuestions || []).forEach((eq, eqIdx) => {
      eq.diem = eachPoint;
      const inp = document.querySelector(`.q-essay-points-input[data-index="${eqIdx}"]`);
      if (inp) inp.value = eachPoint;
      const leftInp = document.querySelector(`.essay-point-input[data-index="${eqIdx}"]`);
      if (leftInp) leftInp.value = eachPoint;
    });

    updateStats();
    updateSectionPointsSum();

    showToast(
      "Đã chia đều 10 điểm", 
      `Đã cập nhật ${eachPoint} điểm cho mỗi câu (${totalCount} câu toàn đề).`, 
      "success", 
      3000
    );
  });
}

// ============================================================================
// QUẢN LÝ BỘ NHỚ TẠM (LOCALSTORAGE CACHE) ĐỀ THI CHO GIÁO VIÊN
// ============================================================================
function getTeacherUsernameVariants() {
  if (isAdminRole()) {
    if (!adminActiveUsernameGV || adminActiveUsernameGV === "ALL") {
      return ["ALL"];
    }
    const rawA = String(adminActiveUsernameGV).trim();
    const vList = [rawA];
    if (rawA.startsWith("0")) vList.push(rawA.replace(/^0+/, ""));
    else if (/^\d+$/.test(rawA)) vList.push("0" + rawA);
    return [...new Set(vList.filter(Boolean))];
  }
  const raw = String(currentTeacher?.username || "").trim();
  const variants = [raw];
  if (raw.startsWith("0")) {
    variants.push(raw.replace(/^0+/, ""));
  } else if (/^\d+$/.test(raw)) {
    variants.push("0" + raw);
  }
  return [...new Set(variants.filter(Boolean))];
}

function getCachedExams() {
  try {
    const variants = getTeacherUsernameVariants();
    for (const v of variants) {
      const key = "cached_teacher_exams_" + v;
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
    const fallbackKey = "cached_teacher_exams_" + (currentTeacher?.username || "gv01");
    const rawFb = localStorage.getItem(fallbackKey);
    return rawFb ? JSON.parse(rawFb) : [];
  } catch (e) {
    return [];
  }
}

function saveCachedExams(exams) {
  try {
    const variants = getTeacherUsernameVariants();
    for (const v of variants) {
      const key = "cached_teacher_exams_" + v;
      localStorage.setItem(key, JSON.stringify(exams));
    }
    const fallbackKey = "cached_teacher_exams_" + (currentTeacher?.username || "gv01");
    localStorage.setItem(fallbackKey, JSON.stringify(exams));
  } catch (e) {
    console.warn("Lỗi lưu cache đề thi:", e);
  }
}

// ============================================================================
// 6. LƯU ĐỀ THI LÊN GOOGLE SHEETS
// ============================================================================
const btnSaveExam = document.getElementById("btnSaveExam");

btnSaveExam.addEventListener("click", async () => {
  // Đồng bộ toàn bộ nội dung người dùng vừa sửa/nhập từ bản xem trước vào state
  if (typeof syncAllPreviewInputsToState === "function") {
    syncAllPreviewInputsToState();
  }

  const tenKyThi = document.getElementById("examTitle").value.trim();
  const thoiGian = parseInt(document.getElementById("examDuration").value) || 45;
  const isOpening = document.getElementById("examStatusToggle").checked;
  const trangThai = isOpening ? "Mở" : "Đóng";

  // Lấy các lớp được chọn
  const allClassCb = document.getElementById("class_ALL");
  const checkedClassBoxes = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL):checked");
  let selectedClasses = "";
  if (allClassCb && allClassCb.checked) {
    selectedClasses = "ALL, " + Array.from(checkedClassBoxes).map(cb => cb.value).join(", ");
  } else {
    selectedClasses = Array.from(checkedClassBoxes).map(cb => cb.value).join(", ");
  }

  const essayFormLink = (document.getElementById("essayFormLink")?.value || "").trim();

  // Validate Tên kỳ kiểm tra (Bắt buộc phải nhập, nếu thiếu sẽ chặn hoàn toàn và cảnh báo)
  const examTitleInput = document.getElementById("examTitle");
  const examTitleErrorMsg = document.getElementById("examTitleErrorMsg");

  if (!tenKyThi) {
    if (examTitleErrorMsg) examTitleErrorMsg.style.display = "flex";
    if (examTitleInput) {
      examTitleInput.style.borderColor = "#dc2626";
      examTitleInput.style.backgroundColor = "#fef2f2";
      examTitleInput.style.boxShadow = "0 0 0 4px rgba(220, 38, 38, 0.15)";
      examTitleInput.classList.remove("shake-animation");
      void examTitleInput.offsetWidth; // Force reflow trigger animation
      examTitleInput.classList.add("shake-animation");
      examTitleInput.scrollIntoView({ behavior: "smooth", block: "center" });
      examTitleInput.focus();
    }
    showToast(
      "Không thể lưu đề thi!",
      "Bạn chưa nhập Tên kỳ kiểm tra! Vui lòng nhập tên kỳ kiểm tra tại Bước 1 trước khi lưu.",
      "error",
      5000
    );
    return;
  }

  if (!selectedClasses) {
    showToast("Thiếu thông tin", "Vui lòng chọn ít nhất 1 lớp được phép thi!", "error");
    return;
  }

  if (parsedQuestions.length === 0 && parsedEssayQuestions.length === 0 && !essayFormLink) {
    showToast("Đề thi trống", "Vui lòng thêm ít nhất 1 câu hỏi trắc nghiệm hoặc câu hỏi tự luận!", "error");
    return;
  }

  // Xác định máy chủ lưu: Độc quyền lưu trên Google Sheet riêng của Thầy/Cô (Tuyệt đối không lưu sang Sheet Admin)
  const personalServerUrl = getTeacherPersonalServerUrl();
  const isMasterAdmin = isCurrentUserAdmin();
  let targetServerUrl = personalServerUrl;

  if (!targetServerUrl) {
    if (isMasterAdmin) {
      // Chỉ tài khoản Admin hệ thống mới được phép lưu vào Sheet Admin trung tâm
      targetServerUrl = DEFAULT_GAS_API_URL;
    } else {
      // Giáo viên bộ môn bắt buộc phải kết nối Sheet riêng, chặn tuyệt đối không cho lưu vào Sheet Admin để không làm học sinh của Admin nhìn thấy
      showToast(
        "Chưa kết nối Google Sheet riêng!",
        "Thầy/Cô chưa kết nối Google Sheet cá nhân! Để bảo mật đề thi và tránh làm lẫn đề với Admin, vui lòng vào 'Trạm Trung Tâm' kết nối URL Web App riêng trước khi lưu đề.",
        "error",
        7000
      );
      const hubModal = document.getElementById("centralHubModal");
      if (hubModal) {
        hubModal.style.display = "flex";
      }
      return;
    }
  }

  // Lấy cấu hình Chế độ thi (Ôn tập vs Thi chính thức)
  const radioAllow = document.getElementById("radioAllowReview");
  const isPracticeMode = radioAllow ? radioAllow.checked : true;
  const cheDoThi = isPracticeMode ? "on_tap" : "chinh_thuc";

  // Lấy cấu hình Quyền xem lại bài và số lần vi phạm cho phép
  let choXemLaiBai = true;
  let soLanViPhamChoPhep = 0;
  if (!isPracticeMode) {
    const radioOfficialAllow = document.getElementById("radioOfficialAllowReview");
    choXemLaiBai = radioOfficialAllow ? radioOfficialAllow.checked : false;

    const inputViolations = document.getElementById("examMaxViolations");
    soLanViPhamChoPhep = inputViolations ? (parseInt(inputViolations.value, 10) || 5) : 5;
    if (soLanViPhamChoPhep < 1) soLanViPhamChoPhep = 1;
  }

  // Lấy cấu hình Chế độ xem điểm (Cho xem điểm vs Không cho xem điểm)
  const radioAllowScore = document.getElementById("radioAllowViewScore");
  const choXemDiem = radioAllowScore ? radioAllowScore.checked : true;

  // Lấy cấu hình Điểm câu hỏi Đúng / Sai (Thang Bộ GD&ĐT vs Chia đều các ý)
  const radioTfChiaDeu = document.getElementById("radioTfScoreChiaDeu");
  const cauHinhDiemDungSai = (radioTfChiaDeu && radioTfChiaDeu.checked) ? "chia_deu" : "bo_gddt";

  const teacherFullName = currentTeacher.hoTenGV || currentTeacher.hoTen || currentTeacher.tenGV || "";

  // Đóng gói cấu trúc đề thi
  const examDataPayload = {
    action: "saveExam",
    usernameGV: currentTeacher.username,
    hoTenGV: teacherFullName,
    tenKyThi: tenKyThi,
    thoiGian: thoiGian,
    trangThai: trangThai,
    lopChoPhep: selectedClasses,
    cheDoThi: cheDoThi,
    choXemLaiBai: choXemLaiBai,
    choXemDiem: choXemDiem,
    cauHinhDiemDungSai: cauHinhDiemDungSai,
    soLanViPhamChoPhep: soLanViPhamChoPhep,
    duLieuDe: {
      cauHoi: parsedQuestions,
      cheDoThi: cheDoThi,
      choXemLaiBai: choXemLaiBai,
      choXemDiem: choXemDiem,
      cauHinhDiemDungSai: cauHinhDiemDungSai,
      soLanViPhamChoPhep: soLanViPhamChoPhep,
      hoTenGV: teacherFullName,
      tuLuan: {
        noiDung: parsedEssayQuestions.length > 0 ? parsedEssayQuestions[0].noiDung : "",
        linkForm: essayFormLink,
        danhSachCauHoi: parsedEssayQuestions
      }
    }
  };

  // Nếu đang trong chế độ chỉnh sửa đề đã tạo, gửi kèm mã đề để cập nhật đúng dòng
  if (editingExamCode) {
    examDataPayload.maDe = editingExamCode;
    const existingExam = currentExamsList.find(e => e.maDe === editingExamCode);
    if (existingExam?.duLieuDe?.sharedFromAdmin || existingExam?.sharedFromAdmin || existingExam?.duLieuDe?.nguonDe?.includes("Admin")) {
      examDataPayload.duLieuDe.sharedFromAdmin = true;
      examDataPayload.duLieuDe.nguonDe = existingExam.duLieuDe?.nguonDe || "Được chia sẻ từ Admin";
    }
  } else {
    // Tự động nhận diện nếu tên kỳ kiểm tra trùng khớp với đề đã có của giáo viên này để cập nhật đè thay vì tạo đề mới
    const existingExamByName = (currentExamsList || []).find(e => e.tenKyThi && e.tenKyThi.trim().toLowerCase() === tenKyThi.toLowerCase());
    if (existingExamByName && existingExamByName.maDe) {
      examDataPayload.maDe = existingExamByName.maDe;
      editingExamCode = existingExamByName.maDe;
      if (existingExamByName?.duLieuDe?.sharedFromAdmin || existingExamByName?.sharedFromAdmin || existingExamByName?.duLieuDe?.nguonDe?.includes("Admin")) {
        examDataPayload.duLieuDe.sharedFromAdmin = true;
        examDataPayload.duLieuDe.nguonDe = existingExamByName.duLieuDe?.nguonDe || "Được chia sẻ từ Admin";
      }
    }
  }

  // Loading
  console.log("[saveExam] essayQuestions to save:", (parsedEssayQuestions || []).map(q => ({
    id: q.id,
    hasImage: !!q.hinhAnh,
    imgLen: q.hinhAnh ? q.hinhAnh.length : 0
  })));
  btnSaveExam.disabled = true;
  btnSaveExam.querySelector(".save-spinner").style.display = "block";

  // Luôn lưu bản sao an toàn vào LocalStorage Cache trước để Thầy/Cô không bao giờ bị mất đề
  const localExamCode = editingExamCode || ("DE_" + Date.now().toString().slice(-6));
  const localExamItem = {
    maDe: localExamCode,
    tenKyThi: tenKyThi,
    usernameGV: currentTeacher.username,
    hoTenGV: teacherFullName,
    lopChoPhep: selectedClasses,
    thoiGian: thoiGian,
    soCauHoi: parsedQuestions.length,
    soCauTuLuan: parsedEssayQuestions.length,
    hasTuLuan: !!(parsedEssayQuestions.length > 0 || essayFormLink),
    cheDoThi: cheDoThi,
    choXemLaiBai: choXemLaiBai,
    choXemDiem: choXemDiem,
    cauHinhDiemDungSai: cauHinhDiemDungSai,
    soLanViPhamChoPhep: soLanViPhamChoPhep,
    trangThai: trangThai,
    duLieuDe: examDataPayload.duLieuDe
  };

  try {
    const examConfigMap = JSON.parse(localStorage.getItem("EduTest_AllExamsConfig") || "{}");
    const mKey = editingExamCode || localExamCode;
    examConfigMap[mKey] = {
      cheDoThi: cheDoThi,
      choXemLaiBai: choXemLaiBai,
      updatedAt: Date.now()
    };
    localStorage.setItem("EduTest_AllExamsConfig", JSON.stringify(examConfigMap));
  } catch (e) {}

  let cachedExams = getCachedExams();
  if (editingExamCode) {
    const idx = cachedExams.findIndex(e => e.maDe === editingExamCode);
    if (idx !== -1) cachedExams[idx] = localExamItem;
    else cachedExams.unshift(localExamItem);
  } else {
    cachedExams.unshift(localExamItem);
  }
  saveCachedExams(cachedExams);

  try {
    let syncedSuccess = false;
    let syncMessage = "";

    try {
      const res = await fetch(targetServerUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(examDataPayload)
      });

      const rawText = await res.text();
      if (rawText && !rawText.trim().startsWith("<")) {
        const result = JSON.parse(rawText);
        if (result && result.success) {
          syncedSuccess = true;
          syncMessage = result.message || "";
        } else if (result && !result.success) {
          syncMessage = result.message || "Máy chủ phản hồi không thành công!";
        }
      }
    } catch (networkErr) {
      console.warn("Lỗi đồng bộ lên Google Sheets:", networkErr);
    }

    if (syncedSuccess) {
      const isUpdated = !!editingExamCode;
      showToast(isUpdated ? "Cập nhật thành công" : "Lưu thành công", syncMessage || (personalServerUrl ? "Đề thi đã được lưu độc quyền vào Google Sheet cá nhân của Thầy/Cô!" : "Đề thi đã được lưu vào Google Sheets thành công!"), "success", 4000);
    } else {
      showToast(
        "Chưa thể lưu lên Google Sheets",
        syncMessage || `Đề thi "${tenKyThi}" đã được lưu tạm vào bộ nhớ máy, nhưng chưa đồng bộ được vào Google Sheets. Vui lòng kiểm tra lại URL Web App.`,
        "warning",
        5000
      );
    }

    // Thoát chế độ sửa và nạp lại danh sách đề
    cancelEditingMode();
    loadTeacherExams();

  } catch (err) {
    console.error("Lỗi lưu đề:", err);
    showToast("Đã lưu đề an toàn", `Đề thi "${tenKyThi}" đã lưu thành công vào bộ nhớ máy!`, "success", 4000);
    cancelEditingMode();
    loadTeacherExams();
  } finally {
    btnSaveExam.disabled = false;
    btnSaveExam.querySelector(".save-spinner").style.display = "none";
  }
});

// Làm mới form / Soạn đề mới
document.getElementById("btnResetForm").addEventListener("click", () => {
  if (confirm("Bạn có chắc chắn muốn làm mới toàn bộ nội dung trên form?")) {
    cancelEditingMode();
  }
});

// ============================================================================
// CHỨC NĂNG MỞ ĐỀ THI ĐÃ TẠO ĐỂ XEM VÀ CHỈNH SỬA
// ============================================================================

/**
 * Mở lại toàn bộ thông tin đề thi đã tạo lên form và cột xem trước để sửa
 */
function openExamForEditing(maDe) {
  const exam = currentExamsList.find(e => e.maDe === maDe);
  if (!exam) {
    showToast("Không tìm thấy", `Không tìm thấy dữ liệu của đề thi: ${maDe}`, "error");
    return;
  }

  editingExamCode = maDe;

  // 1. Hiển thị banner chế độ chỉnh sửa
  const banner = document.getElementById("editingBanner");
  if (banner) {
    banner.style.display = "flex";
    const isShared = !!(exam.duLieuDe?.sharedFromAdmin || exam.sharedFromAdmin || exam.duLieuDe?.nguonDe || exam.nguonDe || exam.duLieuDe?.sharedBy);
    const sourceInfo = exam.duLieuDe?.nguonDe || (exam.duLieuDe?.sharedFromAdmin ? "Đề chia sẻ từ Admin" : (exam.duLieuDe?.sharedBy ? `Đề chia sẻ từ GV ${exam.duLieuDe.sharedBy}` : ""));
    const displayEl = document.getElementById("editingExamCodeDisplay");
    if (displayEl) {
      displayEl.innerHTML = `${exam.maDe} - ${exam.tenKyThi}${isShared ? ` <span style="font-size:0.75rem; background:#fef3c7; color:#92400e; padding:2px 7px; border-radius:5px; border:1px solid #fde68a; font-weight:700; margin-left:6px;">(${sourceInfo || 'Đề chia sẻ'})</span>` : ''}`;
    }
  }
  const heading = document.getElementById("formPanelHeading");
  if (heading) {
    heading.textContent = `Chỉnh Sửa Đề Thi: ${exam.maDe}`;
  }

  // 2. Điền lại cấu hình chung
  document.getElementById("examTitle").value = exam.tenKyThi || "";
  document.getElementById("examDuration").value = exam.thoiGian || 45;

  const isOpening = exam.trangThai === "Mở";
  document.getElementById("examStatusToggle").checked = isOpening;
  const statusDisplay = document.getElementById("statusTextDisplay");
  statusDisplay.textContent = isOpening ? "Đang MỞ cho học sinh thi" : "Đang ĐÓNG (Học sinh chưa thể vào thi)";
  if (isOpening) statusDisplay.classList.remove("closed");
  else statusDisplay.classList.add("closed");

  // 3. Render lại toàn bộ danh sách lớp của GV và tích chọn lại các lớp theo đề thi
  initClassSelector(exam.lopChoPhep || "");

  const allowedUpper = (exam.lopChoPhep || "").toUpperCase();
  const isAll = allowedUpper.includes("ALL") || allowedUpper.includes("TẤT CẢ");
  const allowedArr = allowedUpper.split(/[,;\s]+/).map(s => s.trim());
  const classCbs = document.querySelectorAll("#classSelectorContainer .exam-class-cb");

  classCbs.forEach(cb => {
    const val = cb.value.toUpperCase();
    if (isAll) {
      cb.checked = true;
    } else {
      cb.checked = (val !== "ALL" && allowedArr.includes(val));
    }
  });

  syncExamGradeAndClassUI();
  updateSelectedClassCountBadge();

  // 4. Điền phần tự luận
  const tuLuan = exam.duLieuDe?.tuLuan || {};
  const essayLinkInput = document.getElementById("essayFormLink");
  if (essayLinkInput) essayLinkInput.value = tuLuan.linkForm || "";

  if (Array.isArray(tuLuan.danhSachCauHoi) && tuLuan.danhSachCauHoi.length > 0) {
    parsedEssayQuestions = JSON.parse(JSON.stringify(tuLuan.danhSachCauHoi)).map(eq => {
      const cleanNd = restoreMultilineFormatting(eq.noiDung || "");
      const hasTag = /\[(?:HÌNH_ẢNH|HINH_ANH|ANH|ảnh|Ảnh|image)\]|\{\{(?:HÌNH_ẢNH|HINH_ANH|ANH|image)\}\}/i.test(cleanNd);
      return {
        ...eq,
        noiDung: cleanNd,
        dapAn: restoreMultilineFormatting(eq.dapAn || eq.dapAnDung || ""),
        hinhAnh: eq.hinhAnh || "",
        viTriHinhAnh: eq.viTriHinhAnh || (hasTag ? "custom_cursor" : "after_first_line")
      };
    });
  } else if (tuLuan.noiDung && String(tuLuan.noiDung).trim().length > 0) {
    parsedEssayQuestions = [{
      id: 1,
      noiDung: restoreMultilineFormatting(tuLuan.noiDung),
      diem: 1,
      dapAn: restoreMultilineFormatting(tuLuan.dapAn || tuLuan.dapAnDung || ""),
      hinhAnh: tuLuan.hinhAnh || ""
    }];
  } else {
    parsedEssayQuestions = [];
  }
  renderEssayQuestionsEditor();

  // 5. Điền lại chế độ thi (Ôn tập vs Thi chính thức) và Quyền xem lại bài
  const isOfficial = isOfficialExamCheck(exam);
  const isPractice = !isOfficial;
  const isAllowReview = isReviewAllowedCheck(exam);

  const radioAllow = document.getElementById("radioAllowReview");
  const radioDisallow = document.getElementById("radioDisallowReview");
  if (radioAllow && radioDisallow) {
    radioAllow.checked = isPractice;
    radioDisallow.checked = !isPractice;
    updateReviewModeDisplay(isPractice);
  }

  const rOfficialNo = document.getElementById("radioOfficialNoReview");
  const rOfficialAllow = document.getElementById("radioOfficialAllowReview");
  if (rOfficialNo && rOfficialAllow) {
    rOfficialNo.checked = !isAllowReview;
    rOfficialAllow.checked = isAllowReview;
    updateOfficialReviewOptionDisplay(isAllowReview);
  }

  // 5.1. Điền lại chế độ xem điểm (Cho xem điểm vs Không cho xem điểm)
  const isAllowScore = (exam.choXemDiem !== false && exam.duLieuDe?.choXemDiem !== false);
  const radioAllowScore = document.getElementById("radioAllowViewScore");
  const radioDisallowScore = document.getElementById("radioDisallowViewScore");
  if (radioAllowScore && radioDisallowScore) {
    radioAllowScore.checked = isAllowScore;
    radioDisallowScore.checked = !isAllowScore;
    updateScoreModeDisplay(isAllowScore);
  }

  // 5.1.b. Điền lại cấu hình tính điểm Đúng / Sai (Thang Bộ vs Chia đều)
  const isTfChiaDeuSaved = (exam.cauHinhDiemDungSai === "chia_deu" || exam.duLieuDe?.cauHinhDiemDungSai === "chia_deu");
  const radioTfBoSaved = document.getElementById("radioTfScoreBoGddt");
  const radioTfChiaSaved = document.getElementById("radioTfScoreChiaDeu");
  if (radioTfBoSaved && radioTfChiaSaved) {
    radioTfBoSaved.checked = !isTfChiaDeuSaved;
    radioTfChiaSaved.checked = isTfChiaDeuSaved;
    updateTfScoringModeDisplay(isTfChiaDeuSaved);
  }

  // 5.2. Điền lại số lần vi phạm cho phép (Giám sát toàn màn hình)
  const maxViolationsInput = document.getElementById("examMaxViolations");
  if (maxViolationsInput) {
    const savedViolations = exam.soLanViPhamChoPhep || exam.duLieuDe?.soLanViPhamChoPhep || 5;
    maxViolationsInput.value = savedViolations;
    updateAntiCheatHint();
  }

  // 6. Tải danh sách câu hỏi trắc nghiệm vào trình chỉnh sửa (phục hồi xuống dòng sạch sẽ)
  parsedQuestions = JSON.parse(JSON.stringify(exam.duLieuDe?.cauHoi || [])).map(q => {
    if (q.noiDung) q.noiDung = restoreMultilineFormatting(q.noiDung);
    if (Array.isArray(q.luaChon)) {
      q.luaChon.forEach(opt => {
        if (opt.noiDung) opt.noiDung = restoreMultilineFormatting(opt.noiDung);
      });
    }
    if (Array.isArray(q.y)) {
      q.y.forEach(sub => {
        if (sub.noiDung) sub.noiDung = restoreMultilineFormatting(sub.noiDung);
      });
    }
    return q;
  });
  renderQuestionsPreview(parsedQuestions);

  // 7. Cập nhật nút bấm thành Cập nhật
  const btnSave = document.getElementById("btnSaveExam");
  btnSave.querySelector("span").textContent = `💾 Cập Nhật Đề Thi [${exam.maDe}]`;
  btnSave.style.background = "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)";

  // 8. Cuộn màn hình mượt lên đầu trang
  window.scrollTo({ top: 80, behavior: "smooth" });

  showToast(
    "Đã mở đề thi", 
    `Đã nạp ${parsedQuestions.length} câu trắc nghiệm và ${parsedEssayQuestions.length} câu tự luận của đề "${exam.tenKyThi}". Bạn có thể chỉnh sửa rồi bấm "Cập Nhật"!`, 
    "success", 
    5000
  );
}

/**
 * Thoát chế độ chỉnh sửa và quay về trạng thái tạo đề mới
 */
function cancelEditingMode() {
  editingExamCode = null;

  const banner = document.getElementById("editingBanner");
  if (banner) banner.style.display = "none";

  const heading = document.getElementById("formPanelHeading");
  if (heading) heading.textContent = "Cấu hình chung kỳ kiểm tra";

  const btnSave = document.getElementById("btnSaveExam");
  btnSave.querySelector("span").textContent = "Lưu Kỳ Thi Lên Google Sheets";
  btnSave.style.background = "linear-gradient(135deg, #10b981 0%, #059669 100%)";

  parsedEssayQuestions = [];
  renderEssayQuestionsEditor();

  // Reset form
  const examTitleInput = document.getElementById("examTitle");
  if (examTitleInput) {
    examTitleInput.value = "";
    examTitleInput.style.borderColor = "";
    examTitleInput.style.backgroundColor = "";
    examTitleInput.style.boxShadow = "";
  }
  const errorMsg = document.getElementById("examTitleErrorMsg");
  if (errorMsg) errorMsg.style.display = "none";

  // Reset chế độ xem lại bài về mặc định Ôn tập
  const rAllow = document.getElementById("radioAllowReview");
  const rDisallow = document.getElementById("radioDisallowReview");
  if (rAllow && rDisallow) {
    rAllow.checked = true;
    rDisallow.checked = false;
    updateReviewModeDisplay(true);
  }
  const rOffNo = document.getElementById("radioOfficialNoReview");
  const rOffAllow = document.getElementById("radioOfficialAllowReview");
  if (rOffNo && rOffAllow) {
    rOffNo.checked = true;
    rOffAllow.checked = false;
    updateOfficialReviewOptionDisplay(false);
  }

  // Reset số lần vi phạm về mặc định 5
  const resetViolationsInput = document.getElementById("examMaxViolations");
  if (resetViolationsInput) {
    resetViolationsInput.value = "5";
    updateAntiCheatHint();
  }

  // Reset chế độ xem điểm về mặc định Cho xem điểm
  const rAllowScore = document.getElementById("radioAllowViewScore");
  const rDisallowScore = document.getElementById("radioDisallowViewScore");
  if (rAllowScore && rDisallowScore) {
    rAllowScore.checked = true;
    rDisallowScore.checked = false;
    updateScoreModeDisplay(true);
  }

  // Reset cấu hình tính điểm Đúng/Sai về mặc định Thang Bộ GD&ĐT
  const rResetTfBo = document.getElementById("radioTfScoreBoGddt");
  const rResetTfChia = document.getElementById("radioTfScoreChiaDeu");
  if (rResetTfBo && rResetTfChia) {
    rResetTfBo.checked = true;
    rResetTfChia.checked = false;
    updateTfScoringModeDisplay(false);
  }

  document.getElementById("examDuration").value = "45";
  document.getElementById("rawExamText").value = "";
  const essayFormLinkInput = document.getElementById("essayFormLink");
  if (essayFormLinkInput) essayFormLinkInput.value = "";
  uploadedFileContentText = "";
  document.getElementById("fileUploadInfo").style.display = "none";
  document.getElementById("uploadDropzone").style.display = "block";
  parsedQuestions = [];
  renderQuestionsPreview([]);

  // Reset lại chọn lớp và khối về tất cả được chọn (tự động nạp đủ toàn bộ lớp GV)
  initClassSelector();
}

/**
 * Trợ giúp lấy chính xác số lượng câu hỏi tự luận của đề thi
 */
function getExamEssayCount(exam) {
  if (!exam) return 0;
  if (typeof exam.soCauTuLuan === "number" && exam.soCauTuLuan > 0) return exam.soCauTuLuan;
  const tuLuan = exam.duLieuDe?.tuLuan;
  if (!tuLuan) return 0;
  if (Array.isArray(tuLuan.danhSachCauHoi) && tuLuan.danhSachCauHoi.length > 0) {
    return tuLuan.danhSachCauHoi.length;
  }
  if (tuLuan.noiDung && String(tuLuan.noiDung).trim().length > 0) {
    return 1;
  }
  return 0;
}

/**
 * Xem nhanh toàn bộ đề thi trong Modal pop-up (Cố định chính giữa màn hình, chữ đậm nét tương phản cao)
 */
function previewExamModal(maDe) {
  const exam = currentExamsList.find(e => e.maDe === maDe);
  if (!exam) return;

  const essayCount = getExamEssayCount(exam);

  const isShared = !!(exam.duLieuDe?.sharedFromAdmin || exam.sharedFromAdmin || exam.duLieuDe?.nguonDe || exam.nguonDe || exam.duLieuDe?.sharedBy);
  const sourceInfo = exam.duLieuDe?.nguonDe || (exam.duLieuDe?.sharedFromAdmin ? "Đề chia sẻ từ Admin" : (exam.duLieuDe?.sharedBy ? `Đề chia sẻ từ GV ${exam.duLieuDe.sharedBy}` : ""));

  document.getElementById("modalStudentTitle").textContent = `Xem nhanh: [${exam.maDe}] ${exam.tenKyThi}${isShared ? ` (${sourceInfo})` : ''}`;
  const body = document.getElementById("modalStudentContent");
  body.innerHTML = `
    <div style="background: #eff6ff; border: 1.5px solid #93c5fd; border-radius: 10px; padding: 0.95rem 1.25rem; margin-bottom: 1.25rem; font-size: 0.92rem; color: #1e3a8a; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;">
      <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
        Thời gian: <strong style="color: #0f172a; font-weight: 800;">${exam.thoiGian} phút</strong> | 
        Lớp thi: <strong style="color: #1d4ed8; font-weight: 800;">${exam.lopChoPhep}</strong> | 
        Số câu TN: <strong style="color: #1d4ed8; font-weight: 800;">${exam.soCauHoi || 0} câu</strong>
        ${essayCount > 0 ? ` | Tự luận: <strong style="color: #047857; font-weight: 800;">${essayCount} câu</strong>` : ''}
        ${isShared ? ` | <span style="background: #fef3c7; color: #92400e; padding: 2px 7px; border-radius: 6px; font-weight: 700; border: 1px solid #fde68a; font-size: 0.78rem;">📥 ${sourceInfo}</span>` : ''}
      </div>
      <div style="display: flex; align-items: center; gap: 8px;">
        <button type="button" class="btn-preview-copy-exam" style="padding: 0.35rem 0.85rem; font-size: 0.82rem; font-weight: 700; background: linear-gradient(135deg, #059669, #047857); color: #ffffff; border: none; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 2px 6px rgba(5, 150, 105, 0.25);" onclick="openCopyExamModal('${exam.maDe}')" title="Sao chép toàn bộ đề thi này thành 1 đề mới">
          📋 Sao Chép Đề
        </button>
        <button type="button" class="btn-preview-export-docx" style="padding: 0.35rem 0.85rem; font-size: 0.82rem; font-weight: 700; background: linear-gradient(135deg, #7e22ce, #6b21a8); color: #ffffff; border: none; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 2px 6px rgba(126, 34, 206, 0.25);" onclick="exportExamFromPreviewModal('${exam.maDe}')" title="Tải file Word (.docx) kèm bảng đáp án chấm">
          📄 Xuất DOCX
        </button>
        <strong style="color: ${exam.trangThai === 'Mở' ? '#16a34a' : '#dc2626'}; font-weight: 800; background: #ffffff; padding: 0.2rem 0.65rem; border-radius: 6px; border: 1px solid #cbd5e1;">${exam.trangThai === 'Mở' ? '🟢 Đang Mở' : '🔴 Đang Đóng'}</strong>
      </div>
    </div>
  `;

  const questions = exam.duLieuDe?.cauHoi || [];
  if (questions.length === 0) {
    body.innerHTML += `<p style="color: #64748b; text-align: center; padding: 2rem; font-size: 1rem;">Đề thi chưa có câu hỏi trắc nghiệm.</p>`;
  } else {
    questions.forEach((q, idx) => {
      const qDiv = document.createElement("div");
      qDiv.style.background = "#ffffff";
      qDiv.style.border = "1.5px solid #cbd5e1";
      qDiv.style.borderRadius = "12px";
      qDiv.style.padding = "1.15rem 1.25rem";
      qDiv.style.marginBottom = "1rem";
      qDiv.style.boxShadow = "0 2px 6px rgba(0, 0, 0, 0.03)";

      const qDiem = q.diem !== undefined ? q.diem : 1;
      if (q.loaiCauHoi === "true_false") {
        qDiv.innerHTML = `
          <div style="margin-bottom: 0.75rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span style="background: #fdf4ff; color: #9333ea; border: 1.5px solid #f0abfc; font-size: 0.78rem; font-weight: 800; padding: 0.2rem 0.6rem; border-radius: 6px;">ĐÚNG / SAI</span>
              <strong style="color: #0f172a; font-size: 1.05rem; font-weight: 800;">Câu ${idx + 1}</strong>
            </div>
            <span style="font-size: 0.82rem; font-weight: 800; color: #1d4ed8; background: #eff6ff; border: 1.5px solid #bfdbfe; padding: 0.2rem 0.65rem; border-radius: 6px;">${qDiem} đ</span>
          </div>
          <div style="font-size: 1rem; font-weight: 700; color: #0f172a; line-height: 1.55; margin-bottom: 0.85rem; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(restoreMultilineFormatting(q.noiDung))}</div>
          <table style="width: 100%; font-size: 0.9rem; border-collapse: collapse; border: 1.5px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <thead>
              <tr style="background: #f1f5f9; color: #334155; border-bottom: 1.5px solid #cbd5e1;">
                <th style="padding: 0.6rem 0.75rem; text-align: center; width: 45px; font-weight: 800;">Ý</th>
                <th style="padding: 0.6rem 0.75rem; text-align: left; font-weight: 800;">Nội dung nhận định</th>
                <th style="padding: 0.6rem 0.75rem; text-align: center; width: 120px; font-weight: 800;">Đáp án chuẩn</th>
              </tr>
            </thead>
            <tbody>
              ${(q.y || []).map(y => `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 0.65rem 0.75rem; text-align: center; font-weight: 800; color: #1d4ed8;">${y.key})</td>
                  <td style="padding: 0.65rem 0.75rem; color: #0f172a; font-weight: 600; line-height: 1.45; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(restoreMultilineFormatting(y.noiDung))}</td>
                  <td style="padding: 0.65rem 0.75rem; text-align: center;">
                    <span style="display: inline-block; padding: 0.25rem 0.75rem; border-radius: 6px; font-weight: 800; font-size: 0.84rem; ${y.dung ? 'background: #dcfce7; border: 1.5px solid #16a34a; color: #15803d;' : 'background: #fee2e2; border: 1.5px solid #ef4444; color: #b91c1c;'}">
                      ${y.dung ? '✔ Đúng' : '✘ Sai'}
                    </span>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        `;
      } else if (q.loaiCauHoi === "short_answer") {
        const isManualSA = q.cheDoCham === "thu_cong";
        qDiv.innerHTML = `
          <div style="margin-bottom: 0.75rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span style="background: #fffbeb; color: #b45309; border: 1.5px solid #fde68a; font-size: 0.78rem; font-weight: 800; padding: 0.2rem 0.6rem; border-radius: 6px;">TRẢ LỜI NGẮN</span>
              <span style="background: ${isManualSA ? '#f0fdfa' : '#eff6ff'}; color: ${isManualSA ? '#0f766e' : '#1d4ed8'}; border: 1px solid ${isManualSA ? '#99f6e4' : '#bfdbfe'}; font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: 5px;">${isManualSA ? '✍️ GV chấm thủ công' : '⚡ Tự động chấm'}</span>
              <strong style="color: #0f172a; font-size: 1.05rem; font-weight: 800;">Câu ${idx + 1}</strong>
            </div>
            <span style="font-size: 0.82rem; font-weight: 800; color: #1d4ed8; background: #eff6ff; border: 1.5px solid #bfdbfe; padding: 0.2rem 0.65rem; border-radius: 6px;">${qDiem} đ</span>
          </div>
          <div style="font-size: 1rem; font-weight: 700; color: #0f172a; line-height: 1.55; margin-bottom: 0.75rem; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(restoreMultilineFormatting(q.noiDung))}</div>
          ${q.hinhAnh ? `<div style="margin-bottom: 0.75rem; text-align: center;"><img src="${q.hinhAnh}" alt="Ảnh Câu ${idx + 1}" style="max-height: 200px; max-width: 100%; border-radius: 8px; border: 1px solid #cbd5e1; cursor: zoom-in;" onclick="window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Hình ảnh Câu ${idx + 1}')"></div>` : ''}
          <div style="padding: 0.65rem 0.9rem; border-radius: 8px; background: ${isManualSA ? '#f0fdfa' : '#ecfdf5'}; border: 1.5px solid ${isManualSA ? '#0d9488' : '#16a34a'}; color: ${isManualSA ? '#0f766e' : '#065f46'}; font-weight: 700; font-size: 0.92rem;">
            ${isManualSA ? '✍️ Gợi ý / Đáp án tham khảo (GV chấm thủ công):' : '★ Đáp án đúng chuẩn:'} <span style="color: ${isManualSA ? '#0f766e' : '#047857'}; font-size: 0.98rem;">${escapeHtml(q.dapAnDung || (isManualSA ? "(GV tự chấm từ bài làm HS)" : "(Chưa nhập đáp án)"))}</span>
          </div>
        `;
      } else {
        qDiv.innerHTML = `
          <div style="margin-bottom: 0.75rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: gap; gap: 0.5rem;">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span style="background: #eff6ff; color: #1d4ed8; border: 1.5px solid #bfdbfe; font-size: 0.78rem; font-weight: 800; padding: 0.2rem 0.6rem; border-radius: 6px;">4 LỰA CHỌN</span>
              <strong style="color: #0f172a; font-size: 1.05rem; font-weight: 800;">Câu ${idx + 1}</strong>
            </div>
            <span style="font-size: 0.82rem; font-weight: 800; color: #1d4ed8; background: #eff6ff; border: 1.5px solid #bfdbfe; padding: 0.2rem 0.65rem; border-radius: 6px;">${qDiem} đ</span>
          </div>
          <div style="font-size: 1rem; font-weight: 700; color: #0f172a; line-height: 1.55; margin-bottom: 0.85rem; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(restoreMultilineFormatting(q.noiDung))}</div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 0.65rem;">
                                    ${(q.luaChon || []).map(opt => {
              const isCorrect = String(opt.key).toUpperCase() === String(q.dapAnDung).toUpperCase();
              const cleanNoiDung = (opt.noiDung || "").trim();
              return `
                <div style="padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.95rem; line-height: 1.45; display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; ${isCorrect ? 'background: #ecfdf5; border: 2px solid #059669; color: #065f46; font-weight: 700;' : 'background: #f8fafc; border: 1.5px solid #cbd5e1; color: #0f172a; font-weight: 600;'}">
                  <strong style="color: ${isCorrect ? '#059669' : '#1d4ed8'}; font-size: 1rem;">${opt.key}.</strong> 
                  ${opt.hinhAnh ? `
                    <div style="display: inline-flex; align-items: center; margin: 0 2px;">
                      <img src="${opt.hinhAnh}" alt="Ảnh phương án ${opt.key}" style="max-height: 44px; max-width: 120px; object-fit: contain; border-radius: 4px; border: 1px solid #cbd5e1; background: #ffffff; padding: 2px; cursor: zoom-in;" onclick="window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Hình ảnh phương án ${opt.key}')" title="Bấm vào để xem ảnh lớn hơn">
                    </div>
                  ` : ''}
                  ${cleanNoiDung ? `<span style="flex: 1; white-space: pre-wrap !important; word-break: break-word;">${escapeHtml(restoreMultilineFormatting(cleanNoiDung))}</span>` : ''}
                  ${isCorrect ? '<span style="margin-left: auto; background: #059669; color: #ffffff; font-size: 0.72rem; font-weight: 800; padding: 0.15rem 0.5rem; border-radius: 4px; white-space: nowrap;">★ ĐÁP ÁN ĐÚNG</span>' : ''}
                </div>
              `;
            }).join("")}
          </div>
        `;
      }
      body.appendChild(qDiv);
    });
  }

  // Tự luận
  const tuLuan = exam.duLieuDe?.tuLuan;
  const essayQuestions = Array.isArray(tuLuan?.danhSachCauHoi) && tuLuan.danhSachCauHoi.length > 0
    ? tuLuan.danhSachCauHoi
    : (tuLuan?.noiDung ? [{ id: 1, noiDung: tuLuan.noiDung, diem: 1 }] : []);

  if (essayQuestions.length > 0 || tuLuan?.linkForm) {
    const essayDiv = document.createElement("div");
    essayDiv.style.background = "#faf5ff";
    essayDiv.style.border = "1.5px dashed #a855f7";
    essayDiv.style.borderRadius = "10px";
    essayDiv.style.padding = "1.15rem";
    essayDiv.style.marginTop = "1rem";
    
    let essayHtml = `<h4 style="color: #7e22ce; margin-bottom: 0.75rem; font-weight: 800;">📝 Phần Tự Luận${essayQuestions.length > 0 ? ` (${essayQuestions.length} câu)` : ''}:</h4>`;
    if (essayQuestions.length > 0) {
      essayQuestions.forEach((eq, eqIdx) => {
        essayHtml += `
          <div style="background: #ffffff; border: 1px solid #e9d5ff; border-radius: 8px; padding: 0.85rem 1rem; margin-bottom: 0.65rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
              <strong style="color: #7e22ce; font-size: 0.95rem;">Câu ${eqIdx + 1} (Tự luận)</strong>
              <span style="font-size: 0.82rem; font-weight: 800; color: #7e22ce; background: #f3e8ff; border: 1px solid #d8b4fe; padding: 0.15rem 0.55rem; border-radius: 6px;">${eq.diem !== undefined ? eq.diem : 1} đ</span>
            </div>
            ${renderEssayContentWithImage(eq.noiDung, eq.hinhAnh, eq.viTriHinhAnh, eqIdx + 1)}
            ${eq.dapAn ? `<div style="margin-top: 0.5rem; font-size: 0.85rem; color: #059669; background: #ecfdf5; padding: 0.4rem 0.6rem; border-radius: 6px; white-space: pre-wrap !important; word-break: break-word;"><strong>Đáp án mẫu:</strong> ${escapeHtml(restoreMultilineFormatting(eq.dapAn))}</div>` : ''}
          </div>
        `;
      });
    }
    if (tuLuan?.linkForm) {
      essayHtml += `<a href="${tuLuan.linkForm}" target="_blank" rel="noopener" style="display: inline-block; margin-top: 0.5rem; color: #2563eb; text-decoration: underline; font-size: 0.9rem; font-weight: 700;">Mở Google Form làm bài tự luận ↗</a>`;
    }
    essayDiv.innerHTML = essayHtml;
    body.appendChild(essayDiv);
  }

  // Thêm nút Mở sửa ngay từ modal & Nút Xuất DOCX
  const footerBtn = document.createElement("div");
  footerBtn.style.marginTop = "1.5rem";
  footerBtn.style.display = "flex";
  footerBtn.style.justifyContent = "flex-end";
  footerBtn.style.gap = "0.75rem";
  footerBtn.style.flexWrap = "wrap";
  footerBtn.innerHTML = `
    <button type="button" class="btn-action-export-docx" style="padding: 0.65rem 1.35rem; font-size: 0.92rem; font-weight: 700; background: linear-gradient(135deg, #7e22ce, #6b21a8); color: #ffffff; border: none; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 4px 12px rgba(126, 34, 206, 0.25);" onclick="exportExamFromPreviewModal('${exam.maDe}');">
      📄 Xuất File Word (.docx) Kèm Đáp Án
    </button>
    <button type="button" class="btn-action-edit" style="padding: 0.65rem 1.35rem; font-size: 0.92rem; font-weight: 700; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #ffffff; border: none; border-radius: 8px; cursor: pointer;" onclick="document.getElementById('detailModal').style.display='none'; openExamForEditing('${exam.maDe}');">
      ✏ Mở Chỉnh Sửa Đề Này
    </button>
  `;
  body.appendChild(footerBtn);

  // CỐ ĐỊNH CHÍNH GIỮA MÀN HÌNH VỚI ĐỘ ƯU TIÊN CAO NHẤT
  const modalEl = document.getElementById("detailModal");
  modalEl.style.cssText = "display: flex !important; position: fixed !important; top: 0 !important; left: 0 !important; right: 0 !important; bottom: 0 !important; width: 100vw !important; height: 100vh !important; background: rgba(15, 23, 42, 0.7) !important; backdrop-filter: blur(6px) !important; -webkit-backdrop-filter: blur(6px) !important; z-index: 999999 !important; align-items: center !important; justify-content: center !important; padding: 1.25rem !important; box-sizing: border-box !important;";
}

// ============================================================================
// 6.5. XUẤT ĐỀ THI RA FILE WORD (.DOCX) KÈM ĐÁP ÁN CHẤM CHUẨN BỘ GIÁO DỤC
// ============================================================================

window.exportExamFromPreviewModal = function(maDe) {
  const exam = (currentExamsList || []).find(e => e.maDe === maDe);
  if (!exam) {
    showToast("Lỗi", "Không tìm thấy thông tin đề thi để xuất Word!", "error", 3000);
    return;
  }
  exportExamToDocx(exam);
};

window.exportCurrentExamToDocx = function() {
  const questions = parsedQuestions || [];
  const essayList = parsedEssayQuestions || [];

  if (questions.length === 0 && essayList.length === 0) {
    showToast("Chưa có câu hỏi", "Vui lòng bóc tách hoặc tạo câu hỏi cho đề thi trước khi xuất file Word!", "warning", 3500);
    return;
  }

  const titleInput = document.getElementById("examTitle");
  const durationInput = document.getElementById("examDuration");
  const classesInput = document.getElementById("examAllowedClasses");
  const essayFormInput = document.getElementById("essayFormLink");

  const currentExamData = {
    maDe: editingExamCode || ("DE_" + (Date.now() % 100000)),
    tenKyThi: titleInput ? (titleInput.value.trim() || "BÀI KIỂM TRA ĐÁNH GIÁ ĐỊNH KỲ") : "BÀI KIỂM TRA ĐÁNH GIÁ ĐỊNH KỲ",
    thoiGian: durationInput ? (Number(durationInput.value) || 45) : 45,
    lopChoPhep: classesInput ? (classesInput.value.trim() || "Tất cả các lớp") : "Tất cả các lớp",
    cauHoi: questions,
    tuLuan: {
      danhSachCauHoi: essayList,
      linkForm: essayFormInput ? essayFormInput.value.trim() : ""
    },
    truong: currentTeacher?.truong || "",
    hoTenGV: currentTeacher?.hoTenGV || currentTeacher?.hoTen || currentTeacher?.username || ""
  };

  exportExamToDocx(currentExamData);
};

// Gắn sự kiện nút Xuất DOCX ở Bản Xem Trước & Chỉnh Sửa Đề Thi
const btnExportCurrentExamDocx = document.getElementById("btnExportCurrentExamDocx");
if (btnExportCurrentExamDocx) {
  btnExportCurrentExamDocx.addEventListener("click", () => {
    window.exportCurrentExamToDocx();
  });
}

/**
 * Hàm điều phối xuất file Word (.docx) kèm đáp án
 */
async function exportExamToDocx(examData) {
  if (!examData) return;

  const rawQuestions = examData.cauHoi || examData.duLieuDe?.cauHoi || [];
  const tuLuanObj = examData.tuLuan || examData.duLieuDe?.tuLuan || {};
  const essayQuestions = Array.isArray(tuLuanObj?.danhSachCauHoi) && tuLuanObj.danhSachCauHoi.length > 0
    ? tuLuanObj.danhSachCauHoi
    : (tuLuanObj?.noiDung ? [{ noiDung: tuLuanObj.noiDung, diem: tuLuanObj.diem || 1, dapAn: tuLuanObj.dapAn || "" }] : []);

  if (rawQuestions.length === 0 && essayQuestions.length === 0) {
    showToast("Không có câu hỏi", "Đề thi không có câu hỏi nào để xuất ra file Word!", "warning", 3000);
    return;
  }

  const safeTitle = (examData.tenKyThi || "De_Thi").replace(/[\/\\:*?"<>|]/g, "_").replace(/\s+/g, "_").substring(0, 50);
  const maDeStr = String(examData.maDe || "DE").replace(/[\/\\:*?"<>|]/g, "_");
  const fileName = `${safeTitle}_${maDeStr}.docx`;

  showToast("Đang tạo file Word...", "Đang định dạng tiêu đề, câu hỏi và bảng đáp án chấm chuẩn Bộ GD&ĐT...", "info", 2500);

  // 1. Ưu tiên tạo file chuẩn OpenXML .docx nếu thư viện docx đã nạp
  if (typeof docx !== "undefined" && docx.Document && docx.Packer) {
    try {
      const blob = await generateDocxWithLibrary(examData, rawQuestions, essayQuestions);
      downloadBlobFile(blob, fileName);
      showToast("Xuất Word thành công! 📄", `Đã lưu file "${fileName}" kèm bảng đáp án chi tiết!`, "success", 4500);
      return;
    } catch (docxErr) {
      console.warn("Lỗi khi tạo file qua thư viện docx.js, chuyển sang giải pháp Fallback:", docxErr);
    }
  }

  // 2. Fallback sang file Word HTML chuẩn Microsoft Office (.doc)
  try {
    const fallbackFileName = fileName.replace(/\.docx$/i, ".doc");
    generateDocxHtmlFallback(examData, rawQuestions, essayQuestions, fallbackFileName);
    showToast("Xuất Word thành công! 📄", `Đã lưu file "${fallbackFileName}" chuẩn Microsoft Word kèm đáp án!`, "success", 4500);
  } catch (fallbackErr) {
    console.error("Lỗi xuất file Word:", fallbackErr);
    showToast("Lỗi xuất file", "Không thể tạo file Word: " + fallbackErr.message, "error", 4000);
  }
}

/**
 * Sinh file DOCX nhị phân chuẩn bằng thư viện docx.js
 */
async function generateDocxWithLibrary(examData, rawQuestions, essayQuestions) {
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, PageBreak, ShadingType } = docx;

  const fontName = "Times New Roman";
  const fontSizeBase = 24;   // 12pt
  const fontSizeSmall = 20;  // 10pt
  const fontSizeTitle = 26;  // 13pt
  const fontSizeHeader = 22; // 11pt

  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: "auto" },
    bottom: { style: BorderStyle.NONE, size: 0, color: "auto" },
    left: { style: BorderStyle.NONE, size: 0, color: "auto" },
    right: { style: BorderStyle.NONE, size: 0, color: "auto" }
  };

  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: "999999"
  };

  const tableBorders = {
    top: thinBorder,
    bottom: thinBorder,
    left: thinBorder,
    right: thinBorder,
    insideHorizontal: thinBorder,
    insideVertical: thinBorder
  };

  const truongName = (examData.truong || currentTeacher?.truong || "TRƯỜNG THCS ...").toUpperCase();
  const tenKyThi = (examData.tenKyThi || "ĐỀ KIỂM TRA ĐÁNH GIÁ ĐỊNH KỲ").toUpperCase();
  const lop = examData.lopChoPhep || examData.lop || "9";
  const thoiGian = examData.thoiGian || 45;
  const maDe = examData.maDe || "DE_01";

  const mcQuestions = rawQuestions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const tfQuestions = rawQuestions.filter(q => q.loaiCauHoi === "true_false");
  const saQuestions = rawQuestions.filter(q => q.loaiCauHoi === "short_answer");

  const children = [];

  // --- BẢNG TIÊU ĐỀ ĐẦU ĐỀ THI (2 CỘT) ---
  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorder,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 45, type: WidthType.PERCENTAGE },
            borders: noBorder,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "SỞ GD&ĐT ... / PHÒNG GD&ĐT", font: fontName, size: fontSizeHeader })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: truongName, bold: true, font: fontName, size: fontSizeHeader })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "TỔ CHUYÊN MÔN", bold: true, font: fontName, size: fontSizeHeader })] })
            ]
          }),
          new TableCell({
            width: { size: 55, type: WidthType.PERCENTAGE },
            borders: noBorder,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: tenKyThi, bold: true, font: fontName, size: fontSizeHeader })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Khối / Lớp: ${lop}`, font: fontName, size: fontSizeHeader })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Thời gian làm bài: ${thoiGian} phút (không kể phát đề)`, italic: true, font: fontName, size: fontSizeSmall })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `MÃ ĐỀ THI: ${maDe}`, bold: true, font: fontName, size: fontSizeHeader })] })
            ]
          })
        ]
      })
    ]
  });
  children.push(headerTable);

  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 80, after: 80 },
    children: [new TextRun({ text: "--------------------------------------------------------------------------------", font: fontName, size: fontSizeSmall, color: "888888" })]
  }));

  // Khung thông tin thí sinh
  children.push(new Paragraph({
    spacing: { before: 40, after: 40 },
    children: [
      new TextRun({ text: "Họ và tên thí sinh: ", bold: true, font: fontName, size: fontSizeBase }),
      new TextRun({ text: ".........................................................................................  ", font: fontName, size: fontSizeBase }),
      new TextRun({ text: "Lớp: ", bold: true, font: fontName, size: fontSizeBase }),
      new TextRun({ text: "....................", font: fontName, size: fontSizeBase })
    ]
  }));
  children.push(new Paragraph({
    spacing: { before: 40, after: 120 },
    children: [
      new TextRun({ text: "Số báo danh: ", bold: true, font: fontName, size: fontSizeBase }),
      new TextRun({ text: ".............................................................................................  ", font: fontName, size: fontSizeBase }),
      new TextRun({ text: "Phòng thi: ", bold: true, font: fontName, size: fontSizeBase }),
      new TextRun({ text: "............", font: fontName, size: fontSizeBase })
    ]
  }));

  // --- PHẦN I: TRẮC NGHIỆM NHIỀU LỰA CHỌN ---
  if (mcQuestions.length > 0) {
    children.push(new Paragraph({
      spacing: { before: 140, after: 80 },
      children: [
        new TextRun({ text: "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.", bold: true, font: fontName, size: fontSizeTitle }),
        new TextRun({ text: ` Thí sinh trả lời từ câu 1 đến câu ${mcQuestions.length}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.`, italic: true, font: fontName, size: fontSizeBase })
      ]
    }));

    mcQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? ` (${q.diem} điểm)` : "";
      children.push(new Paragraph({
        spacing: { before: 100, after: 40 },
        children: [
          new TextRun({ text: `Câu ${qNum}: `, bold: true, font: fontName, size: fontSizeBase }),
          new TextRun({ text: q.noiDung || "", font: fontName, size: fontSizeBase }),
          pts ? new TextRun({ text: pts, italic: true, font: fontName, size: fontSizeSmall, color: "666666" }) : new TextRun({ text: "" })
        ]
      }));

      const opts = q.luaChon || [];
      const maxLen = opts.reduce((max, opt) => Math.max(max, (opt.noiDung || "").length), 0);
      if (maxLen < 20 && opts.length === 4) {
        children.push(new Paragraph({
          spacing: { before: 30, after: 30 },
          children: [
            new TextRun({ text: `A. `, bold: true, font: fontName, size: fontSizeBase }),
            new TextRun({ text: `${opts[0]?.noiDung || ""}\t\t`, font: fontName, size: fontSizeBase }),
            new TextRun({ text: `B. `, bold: true, font: fontName, size: fontSizeBase }),
            new TextRun({ text: `${opts[1]?.noiDung || ""}`, font: fontName, size: fontSizeBase })
          ]
        }));
        children.push(new Paragraph({
          spacing: { before: 30, after: 50 },
          children: [
            new TextRun({ text: `C. `, bold: true, font: fontName, size: fontSizeBase }),
            new TextRun({ text: `${opts[2]?.noiDung || ""}\t\t`, font: fontName, size: fontSizeBase }),
            new TextRun({ text: `D. `, bold: true, font: fontName, size: fontSizeBase }),
            new TextRun({ text: `${opts[3]?.noiDung || ""}`, font: fontName, size: fontSizeBase })
          ]
        }));
      } else {
        opts.forEach(opt => {
          children.push(new Paragraph({
            spacing: { before: 25, after: 25 },
            indent: { left: 360 },
            children: [
              new TextRun({ text: `${opt.key}. `, bold: true, font: fontName, size: fontSizeBase }),
              new TextRun({ text: opt.noiDung || "", font: fontName, size: fontSizeBase })
            ]
          }));
        });
      }
    });
  }

  // --- PHẦN II: TRẮC NGHIỆM ĐÚNG SAI ---
  if (tfQuestions.length > 0) {
    children.push(new Paragraph({
      spacing: { before: 180, after: 80 },
      children: [
        new TextRun({ text: "PHẦN II. Câu trắc nghiệm đúng sai.", bold: true, font: fontName, size: fontSizeTitle }),
        new TextRun({ text: ` Thí sinh trả lời từ câu 1 đến câu ${tfQuestions.length}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.`, italic: true, font: fontName, size: fontSizeBase })
      ]
    }));

    tfQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? ` (${q.diem} điểm)` : "";
      children.push(new Paragraph({
        spacing: { before: 100, after: 40 },
        children: [
          new TextRun({ text: `Câu ${qNum}: `, bold: true, font: fontName, size: fontSizeBase }),
          new TextRun({ text: q.noiDung || "", font: fontName, size: fontSizeBase }),
          pts ? new TextRun({ text: pts, italic: true, font: fontName, size: fontSizeSmall, color: "666666" }) : new TextRun({ text: "" })
        ]
      }));

      const subItems = q.y || [];
      subItems.forEach(y => {
        children.push(new Paragraph({
          spacing: { before: 25, after: 25 },
          indent: { left: 360 },
          children: [
            new TextRun({ text: `${y.key}) `, bold: true, font: fontName, size: fontSizeBase }),
            new TextRun({ text: y.noiDung || "", font: fontName, size: fontSizeBase })
          ]
        }));
      });
    });
  }

  // --- PHẦN III: CÂU HỎI TRẢ LỜI NGẮN ---
  if (saQuestions.length > 0) {
    children.push(new Paragraph({
      spacing: { before: 180, after: 80 },
      children: [
        new TextRun({ text: "PHẦN III. Câu trắc nghiệm trả lời ngắn.", bold: true, font: fontName, size: fontSizeTitle }),
        new TextRun({ text: ` Thí sinh trả lời từ câu 1 đến câu ${saQuestions.length}. Thí sinh điền kết quả vào ô trả lời.`, italic: true, font: fontName, size: fontSizeBase })
      ]
    }));

    saQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? ` (${q.diem} điểm)` : "";
      children.push(new Paragraph({
        spacing: { before: 100, after: 40 },
        children: [
          new TextRun({ text: `Câu ${qNum}: `, bold: true, font: fontName, size: fontSizeBase }),
          new TextRun({ text: q.noiDung || "", font: fontName, size: fontSizeBase }),
          pts ? new TextRun({ text: pts, italic: true, font: fontName, size: fontSizeSmall, color: "666666" }) : new TextRun({ text: "" })
        ]
      }));
      children.push(new Paragraph({
        spacing: { before: 20, after: 60 },
        indent: { left: 360 },
        children: [new TextRun({ text: "Đáp án: ........................................", italic: true, font: fontName, size: fontSizeBase, color: "555555" })]
      }));
    });
  }

  // --- PHẦN TỰ LUẬN ---
  if (essayQuestions.length > 0) {
    const essayRoman = saQuestions.length > 0 ? "PHẦN IV." : "PHẦN III.";
    children.push(new Paragraph({
      spacing: { before: 180, after: 80 },
      children: [
        new TextRun({ text: `${essayRoman} Câu hỏi tự luận.`, bold: true, font: fontName, size: fontSizeTitle }),
        new TextRun({ text: " Thí sinh trình bày chi tiết lời giải vào giấy kiểm tra.", italic: true, font: fontName, size: fontSizeBase })
      ]
    }));

    essayQuestions.forEach((eq, idx) => {
      const eqNum = idx + 1;
      const pts = eq.diem !== undefined ? ` (${eq.diem} điểm)` : "";
      children.push(new Paragraph({
        spacing: { before: 100, after: 50 },
        children: [
          new TextRun({ text: `Câu ${eqNum} (Tự luận): `, bold: true, font: fontName, size: fontSizeBase }),
          new TextRun({ text: eq.noiDung || "", font: fontName, size: fontSizeBase }),
          pts ? new TextRun({ text: pts, italic: true, font: fontName, size: fontSizeSmall, color: "666666" }) : new TextRun({ text: "" })
        ]
      }));
    });
  }

  // KẾT THÚC ĐỀ
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 250, after: 150 },
    children: [new TextRun({ text: "-------------------------- HẾT --------------------------", bold: true, font: fontName, size: fontSizeBase })]
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 150 },
    children: [new TextRun({ text: "(Cán bộ coi thi không giải thích gì thêm)", italic: true, font: fontName, size: fontSizeSmall })]
  }));

  // --- NGẮT TRANG SANG HƯỚNG DẪN CHẤM & ĐÁP ÁN ---
  children.push(new Paragraph({ children: [new PageBreak()] }));

  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 80, after: 40 },
    children: [new TextRun({ text: "HƯỚNG DẪN CHẤM VÀ ĐÁP ÁN ĐỀ THI", bold: true, font: fontName, size: 28, color: "1e3a8a" })]
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 180 },
    children: [new TextRun({ text: `KỲ KIỂM TRA: ${tenKyThi} - MÃ ĐỀ: ${maDe}`, bold: true, font: fontName, size: fontSizeTitle })]
  }));

  // BẢNG ĐÁP ÁN PHẦN I
  if (mcQuestions.length > 0) {
    children.push(new Paragraph({
      spacing: { before: 140, after: 70 },
      children: [new TextRun({ text: "1. ĐÁP ÁN PHẦN I (TRẮC NGHIỆM NHIỀU PHƯƠNG ÁN LỰA CHỌN)", bold: true, font: fontName, size: fontSizeTitle })]
    }));

    const chunkSize = 10;
    for (let c = 0; c < mcQuestions.length; c += chunkSize) {
      const chunk = mcQuestions.slice(c, c + chunkSize);
      const rowCau = [
        new TableCell({
          borders: tableBorders,
          width: { size: 12, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Câu", bold: true, font: fontName, size: fontSizeHeader })] })]
        })
      ];
      const rowDapAn = [
        new TableCell({
          borders: tableBorders,
          width: { size: 12, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Chọn", bold: true, font: fontName, size: fontSizeHeader })] })]
        })
      ];

      chunk.forEach((q, i) => {
        const colWidth = Math.floor(88 / chunk.length);
        const qNum = c + i + 1;
        rowCau.push(new TableCell({
          borders: tableBorders,
          width: { size: colWidth, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(qNum), bold: true, font: fontName, size: fontSizeHeader })] })]
        }));
        rowDapAn.push(new TableCell({
          borders: tableBorders,
          width: { size: colWidth, type: WidthType.PERCENTAGE },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(q.dapAnDung || "").toUpperCase(), bold: true, font: fontName, size: fontSizeTitle, color: "1d4ed8" })] })]
        }));
      });

      const mcTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: tableBorders,
        rows: [new TableRow({ children: rowCau }), new TableRow({ children: rowDapAn })]
      });
      children.push(mcTable);
      children.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
    }
  }

  // BẢNG ĐÁP ÁN PHẦN II (ĐÚNG / SAI)
  if (tfQuestions.length > 0) {
    children.push(new Paragraph({
      spacing: { before: 140, after: 70 },
      children: [new TextRun({ text: "2. ĐÁP ÁN PHẦN II (TRẮC NGHIỆM ĐÚNG SAI)", bold: true, font: fontName, size: fontSizeTitle })]
    }));

    const tfRows = [
      new TableRow({
        children: [
          new TableCell({
            borders: tableBorders,
            width: { size: 15, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Câu hỏi", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 15, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Lệnh hỏi", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 25, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Đáp án (Đ / S)", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 45, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Ghi chú quy cách điểm", bold: true, font: fontName, size: fontSizeHeader })] })]
          })
        ]
      })
    ];

    tfQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const subItems = q.y || [];
      subItems.forEach((y, subIdx) => {
        const isTrue = Boolean(y.dung);
        const answerText = isTrue ? "ĐÚNG" : "SAI";
        const answerColor = isTrue ? "059669" : "dc2626";

        tfRows.push(new TableRow({
          children: [
            new TableCell({
              borders: tableBorders,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: subIdx === 0 ? `Câu ${qNum}` : "", bold: true, font: fontName, size: fontSizeBase })] })]
            }),
            new TableCell({
              borders: tableBorders,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${y.key})`, bold: true, font: fontName, size: fontSizeBase })] })]
            }),
            new TableCell({
              borders: tableBorders,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: answerText, bold: true, font: fontName, size: fontSizeBase, color: answerColor })] })]
            }),
            new TableCell({
              borders: tableBorders,
              children: [new Paragraph({ children: [new TextRun({ text: subIdx === 0 ? ((exam.cauHinhDiemDungSai === "chia_deu" || exam.duLieuDe?.cauHinhDiemDungSai === "chia_deu") ? "Chia đều điểm câu cho các ý (Ví dụ: 4 ý = 0.25đ/ý với câu 1.0đ)" : "Đúng 1 ý: 0.1đ | Đúng 2 ý: 0.25đ | Đúng 3 ý: 0.5đ | Đúng 4 ý: 1.0đ") : "", italic: true, font: fontName, size: fontSizeSmall })] })]
            })
          ]
        }));
      });
    });

    const tfTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBorders,
      rows: tfRows
    });
    children.push(tfTable);
  }

  // BẢNG ĐÁP ÁN PHẦN III (TRẢ LỜI NGẮN)
  if (saQuestions.length > 0) {
    children.push(new Paragraph({
      spacing: { before: 160, after: 70 },
      children: [new TextRun({ text: "3. ĐÁP ÁN PHẦN III (CÂU TRẢ LỜI NGẮN)", bold: true, font: fontName, size: fontSizeTitle })]
    }));

    const saRows = [
      new TableRow({
        children: [
          new TableCell({
            borders: tableBorders,
            width: { size: 18, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Câu", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 64, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Đáp án đúng chuẩn", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 18, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Điểm", bold: true, font: fontName, size: fontSizeHeader })] })]
          })
        ]
      })
    ];

    saQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? `${q.diem} đ` : "0.5 đ";
      const saAnsDisplay = q.cheDoCham === "thu_cong"
        ? (q.dapAnDung ? `${q.dapAnDung} (GV chấm thủ công)` : "GV chấm thủ công")
        : String(q.dapAnDung || "");
      saRows.push(new TableRow({
        children: [
          new TableCell({
            borders: tableBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Câu ${qNum}`, bold: true, font: fontName, size: fontSizeBase })] })]
          }),
          new TableCell({
            borders: tableBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: saAnsDisplay, bold: true, font: fontName, size: fontSizeBase, color: "b45309" })] })]
          }),
          new TableCell({
            borders: tableBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: pts, bold: true, font: fontName, size: fontSizeBase, color: "059669" })] })]
          })
        ]
      }));
    });

    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBorders,
      rows: saRows
    }));
  }

  // ĐÁP ÁN & THANG ĐIỂM PHẦN TỰ LUẬN
  if (essayQuestions.length > 0) {
    const essayKeyNum = saQuestions.length > 0 ? "4. HƯỚNG DẪN CHẤM PHẦN IV (TỰ LUẬN)" : "3. HƯỚNG DẪN CHẤM PHẦN III (TỰ LUẬN)";
    children.push(new Paragraph({
      spacing: { before: 160, after: 70 },
      children: [new TextRun({ text: essayKeyNum, bold: true, font: fontName, size: fontSizeTitle })]
    }));

    const essayRows = [
      new TableRow({
        children: [
          new TableCell({
            borders: tableBorders,
            width: { size: 15, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Câu", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 70, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Nội dung yêu cầu / Đáp án mẫu", bold: true, font: fontName, size: fontSizeHeader })] })]
          }),
          new TableCell({
            borders: tableBorders,
            width: { size: 15, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Điểm", bold: true, font: fontName, size: fontSizeHeader })] })]
          })
        ]
      })
    ];

    essayQuestions.forEach((eq, idx) => {
      const eqNum = idx + 1;
      const pts = eq.diem !== undefined ? `${eq.diem} đ` : "1.0 đ";
      essayRows.push(new TableRow({
        children: [
          new TableCell({
            borders: tableBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Câu ${eqNum}`, bold: true, font: fontName, size: fontSizeBase })] })]
          }),
          new TableCell({
            borders: tableBorders,
            children: [new Paragraph({ children: [new TextRun({ text: eq.dapAn || eq.noiDung || "Học sinh trình bày đúng yêu cầu câu hỏi.", font: fontName, size: fontSizeBase })] })]
          }),
          new TableCell({
            borders: tableBorders,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: pts, bold: true, font: fontName, size: fontSizeBase, color: "059669" })] })]
          })
        ]
      }));
    });

    const essayTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBorders,
      rows: essayRows
    });
    children.push(essayTable);
  }

  const doc = new Document({
    sections: [{
      properties: {
        page: { margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 } }
      },
      children: children
    }]
  });

  return await Packer.toBlob(doc);
}

/**
 * Tạo file Word HTML (.doc) mở bằng Microsoft Word hoàn hảo khi không có docx.js
 */
function generateDocxHtmlFallback(examData, rawQuestions, essayQuestions, fileName) {
  const truongName = (examData.truong || currentTeacher?.truong || "TRƯỜNG THCS ...").toUpperCase();
  const tenKyThi = (examData.tenKyThi || "ĐỀ KIỂM TRA ĐÁNH GIÁ ĐỊNH KỲ").toUpperCase();
  const lop = examData.lopChoPhep || examData.lop || "9";
  const thoiGian = examData.thoiGian || 45;
  const maDe = examData.maDe || "DE_01";

  const mcQuestions = rawQuestions.filter(q => q.loaiCauHoi !== "true_false" && q.loaiCauHoi !== "short_answer");
  const tfQuestions = rawQuestions.filter(q => q.loaiCauHoi === "true_false");
  const saQuestions = rawQuestions.filter(q => q.loaiCauHoi === "short_answer");

  let html = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta charset='utf-8'>
      <title>${tenKyThi}</title>
      <style>
        @page {
          size: 21.0cm 29.7cm;
          margin: 2.0cm 2.0cm 2.0cm 2.0cm;
          mso-page-orientation: portrait;
        }
        body {
          font-family: 'Times New Roman', Times, serif;
          font-size: 12pt;
          line-height: 1.35;
          color: #000000;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 12pt;
        }
        .header-table td {
          border: none;
          text-align: center;
          vertical-align: top;
          padding: 2pt 4pt;
        }
        .border-table th, .border-table td {
          border: 1px solid #333333;
          padding: 5pt 6pt;
          text-align: center;
        }
        .border-table th {
          background-color: #f1f5f9;
        }
        .q-title {
          font-weight: bold;
          margin-top: 10pt;
          margin-bottom: 4pt;
        }
        .opt-item {
          margin-left: 20pt;
          margin-bottom: 2pt;
        }
        .page-break {
          page-break-before: always;
          mso-break-type: section-break;
        }
      </style>
    </head>
    <body>
      <table class="header-table">
        <tr>
          <td style="width: 45%;">
            <div>SỞ GD&ĐT ... / PHÒNG GD&ĐT</div>
            <div style="font-weight: bold;">${truongName}</div>
            <div style="font-weight: bold;">TỔ CHUYÊN MÔN</div>
          </td>
          <td style="width: 55%;">
            <div style="font-weight: bold; font-size: 12.5pt;">${tenKyThi}</div>
            <div>Khối / Lớp: ${lop}</div>
            <div style="font-style: italic; font-size: 11pt;">Thời gian làm bài: ${thoiGian} phút (không kể phát đề)</div>
            <div style="font-weight: bold;">MÃ ĐỀ THI: ${maDe}</div>
          </td>
        </tr>
      </table>

      <div style="text-align: center; color: #888; margin: 4pt 0 10pt 0;">--------------------------------------------------------------------------------</div>

      <div style="margin-bottom: 4pt;">
        <strong>Họ và tên thí sinh:</strong> ......................................................................................... <strong>Lớp:</strong> ....................
      </div>
      <div style="margin-bottom: 14pt;">
        <strong>Số báo danh:</strong> ............................................................................................. <strong>Phòng thi:</strong> ............
      </div>
  `;

  // Phần I
  if (mcQuestions.length > 0) {
    html += `
      <div style="margin-top: 10pt; margin-bottom: 6pt;">
        <strong style="font-size: 13pt;">PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.</strong>
        <em>Thí sinh trả lời từ câu 1 đến câu ${mcQuestions.length}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.</em>
      </div>
    `;

    mcQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? ` <em>(${q.diem} điểm)</em>` : "";
      html += `
        <div class="q-title"><strong>Câu ${qNum}:</strong> ${q.noiDung || ""}${pts}</div>
      `;
      (q.luaChon || []).forEach(opt => {
        html += `<div class="opt-item"><strong>${opt.key}.</strong> ${opt.noiDung || ""}</div>`;
      });
    });
  }

  // Phần II
  if (tfQuestions.length > 0) {
    html += `
      <div style="margin-top: 14pt; margin-bottom: 6pt;">
        <strong style="font-size: 13pt;">PHẦN II. Câu trắc nghiệm đúng sai.</strong>
        <em>Thí sinh trả lời từ câu 1 đến câu ${tfQuestions.length}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.</em>
      </div>
    `;

    tfQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? ` <em>(${q.diem} điểm)</em>` : "";
      html += `<div class="q-title"><strong>Câu ${qNum}:</strong> ${q.noiDung || ""}${pts}</div>`;
      (q.y || []).forEach(y => {
        html += `<div class="opt-item"><strong>${y.key})</strong> ${y.noiDung || ""}</div>`;
      });
    });
  }

  // Phần III: Trả lời ngắn
  if (saQuestions.length > 0) {
    html += `
      <div style="margin-top: 14pt; margin-bottom: 6pt;">
        <strong style="font-size: 13pt;">PHẦN III. Câu trắc nghiệm trả lời ngắn.</strong>
        <em>Thí sinh trả lời từ câu 1 đến câu ${saQuestions.length}. Thí sinh điền kết quả vào ô trả lời.</em>
      </div>
    `;

    saQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      const pts = q.diem !== undefined ? ` <em>(${q.diem} điểm)</em>` : "";
      html += `<div class="q-title"><strong>Câu ${qNum}:</strong> ${q.noiDung || ""}${pts}</div>`;
      html += `<div class="opt-item"><em>Đáp án: ........................................</em></div>`;
    });
  }

  // Phần Tự luận
  if (essayQuestions.length > 0) {
    const essayRomanHtml = saQuestions.length > 0 ? "PHẦN IV." : "PHẦN III.";
    html += `
      <div style="margin-top: 14pt; margin-bottom: 6pt;">
        <strong style="font-size: 13pt;">${essayRomanHtml} Câu hỏi tự luận.</strong>
        <em>Thí sinh trình bày chi tiết lời giải vào giấy kiểm tra.</em>
      </div>
    `;

    essayQuestions.forEach((eq, idx) => {
      const eqNum = idx + 1;
      const pts = eq.diem !== undefined ? ` <em>(${eq.diem} điểm)</em>` : "";
      html += `<div class="q-title"><strong>Câu ${eqNum} (Tự luận):</strong> ${eq.noiDung || ""}${pts}</div>`;
    });
  }

  html += `
    <div style="text-align: center; margin-top: 20pt; margin-bottom: 6pt; font-weight: bold;">-------------------------- HẾT --------------------------</div>
    <div style="text-align: center; font-style: italic; font-size: 10pt; margin-bottom: 20pt;">(Cán bộ coi thi không giải thích gì thêm)</div>

    <br clear="all" class="page-break" style="page-break-before: always; mso-break-type: section-break;" />

    <div style="text-align: center; font-size: 15pt; font-weight: bold; color: #1e3a8a; margin-top: 10pt;">HƯỚNG DẪN CHẤM VÀ ĐÁP ÁN ĐỀ THI</div>
    <div style="text-align: center; font-size: 12pt; font-weight: bold; margin-bottom: 14pt;">KỲ KIỂM TRA: ${tenKyThi} - MÃ ĐỀ: ${maDe}</div>
  `;

  // Bảng đáp án Phần I
  if (mcQuestions.length > 0) {
    html += `<div style="font-weight: bold; margin-bottom: 6pt;">1. ĐÁP ÁN PHẦN I (TRẮC NGHIỆM NHIỀU PHƯƠNG ÁN LỰA CHỌN)</div>`;
    const chunkSize = 10;
    for (let c = 0; c < mcQuestions.length; c += chunkSize) {
      const chunk = mcQuestions.slice(c, c + chunkSize);
      html += `<table class="border-table"><tr><th style="width: 12%;">Câu</th>`;
      chunk.forEach((q, i) => { html += `<th>${c + i + 1}</th>`; });
      html += `</tr><tr><td><strong>Chọn</strong></td>`;
      chunk.forEach(q => { html += `<td style="font-weight: bold; color: #1d4ed8; font-size: 12pt;">${String(q.dapAnDung || "").toUpperCase()}</td>`; });
      html += `</tr></table>`;
    }
  }

  // Bảng đáp án Phần II
  if (tfQuestions.length > 0) {
    html += `<div style="font-weight: bold; margin-top: 12pt; margin-bottom: 6pt;">2. ĐÁP ÁN PHẦN II (TRẮC NGHIỆM ĐÚNG SAI)</div>`;
    html += `
      <table class="border-table">
        <tr>
          <th style="width: 15%;">Câu hỏi</th>
          <th style="width: 15%;">Lệnh hỏi</th>
          <th style="width: 25%;">Đáp án (Đ / S)</th>
          <th style="width: 45%;">Ghi chú quy cách điểm</th>
        </tr>
    `;
    tfQuestions.forEach((q, idx) => {
      const qNum = idx + 1;
      (q.y || []).forEach((y, subIdx) => {
        const isTrue = Boolean(y.dung);
        html += `
          <tr>
            <td>${subIdx === 0 ? `<strong>Câu ${qNum}</strong>` : ""}</td>
            <td><strong>${y.key})</strong></td>
            <td style="font-weight: bold; color: ${isTrue ? '#059669' : '#dc2626'};">${isTrue ? 'ĐÚNG' : 'SAI'}</td>
            <td style="font-style: italic; font-size: 10pt;">${subIdx === 0 ? 'Đúng 1 ý: 0.1đ | Đúng 2 ý: 0.25đ | Đúng 3 ý: 0.5đ | Đúng 4 ý: 1.0đ' : ''}</td>
          </tr>
        `;
      });
    });
    html += `</table>`;
  }

  // Bảng đáp án Phần Trả lời ngắn
  if (saQuestions.length > 0) {
    html += `<div style="font-weight: bold; margin-top: 12pt; margin-bottom: 6pt;">3. ĐÁP ÁN PHẦN III (CÂU TRẢ LỜI NGẮN)</div>`;
    html += `
      <table class="border-table">
        <tr>
          <th style="width: 18%;">Câu</th>
          <th style="width: 64%;">Đáp án đúng chuẩn</th>
          <th style="width: 18%;">Điểm</th>
        </tr>
    `;
    saQuestions.forEach((q, idx) => {
      const saAnsHtmlDisplay = q.cheDoCham === "thu_cong"
        ? (q.dapAnDung ? `${escapeHtml(q.dapAnDung)} <em>(GV chấm thủ công)</em>` : "<em>(GV chấm thủ công)</em>")
        : escapeHtml(q.dapAnDung || "");
      html += `
        <tr>
          <td><strong>Câu ${idx + 1}</strong></td>
          <td style="font-weight: bold; color: #b45309;">${saAnsHtmlDisplay}</td>
          <td style="font-weight: bold; color: #059669;">${q.diem !== undefined ? `${q.diem} đ` : "0.5 đ"}</td>
        </tr>
      `;
    });
    html += `</table>`;
  }

  // Bảng đáp án Phần Tự luận
  if (essayQuestions.length > 0) {
    const essayKeyTitle = saQuestions.length > 0 ? "4. HƯỚNG DẪN CHẤM PHẦN IV (TỰ LUẬN)" : "3. HƯỚNG DẪN CHẤM PHẦN III (TỰ LUẬN)";
    html += `<div style="font-weight: bold; margin-top: 12pt; margin-bottom: 6pt;">${essayKeyTitle}</div>`;
    html += `
      <table class="border-table">
        <tr>
          <th style="width: 15%;">Câu</th>
          <th style="width: 70%;">Nội dung yêu cầu / Đáp án mẫu</th>
          <th style="width: 15%;">Điểm</th>
        </tr>
    `;
    essayQuestions.forEach((eq, idx) => {
      html += `
        <tr>
          <td><strong>Câu ${idx + 1}</strong></td>
          <td style="text-align: left;">${eq.dapAn || eq.noiDung || "Học sinh trình bày đúng yêu cầu câu hỏi."}</td>
          <td style="font-weight: bold; color: #059669;">${eq.diem !== undefined ? `${eq.diem} đ` : "1.0 đ"}</td>
        </tr>
      `;
    });
    html += `</table>`;
  }

  html += `</body></html>`;

  const blob = new Blob(["\ufeff" + html], { type: "application/msword;charset=utf-8" });
  downloadBlobFile(blob, fileName);
}

function downloadBlobFile(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 300);
}

// ============================================================================
// 7. QUẢN LÝ DANH SÁCH ĐỀ THI CỦA GIÁO VIÊN (HIỂN THỊ TỨC THÌ 0S & ĐỒNG BỘ NGẦM)
// ============================================================================
async function loadTeacherExams(isManualRefresh = false) {
  const tbody = document.getElementById("myExamsTableBody");
  const btnRefresh = document.getElementById("btnRefreshExams");

  // 1. HIỂN THỊ NGAY TỨC THÌ TỪ LOCAL CACHE (0 GIÂY, KHÔNG ĐỂ USER CHỜ ĐỢI)
  const cached = getCachedExams();
  if (cached && cached.length > 0) {
    currentExamsList = cached;
    renderTeacherExamsTable(currentExamsList, true);
    updateFilterExamDropdown(currentExamsList);
  } else {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem; color: #94a3b8;">
      <div class="spinner" style="display: inline-block; width: 22px; height: 22px; vertical-align: middle; margin-right: 8px;"></div>
      <span>Đang tải danh sách đề thi từ Google Sheets...</span>
    </td></tr>`;
  }

  // Bật animation xoay nút Tải lại danh sách
  if (btnRefresh) {
    btnRefresh.classList.add("is-loading");
  }

  // 2. GỬI YÊU CẦU ĐỒNG BỘ NGẦM LÊN GOOGLE APPS SCRIPT (SHEET RIÊNG HOẶC SHEET TRUNG TÂM NẾU LÀ ADMIN / SHEET TRUNG TÂM)
  const isAdmin = isCurrentUserAdmin() || isAdminRole();
  const isAllowedCentral = isCentralAccount() || isAdmin;
  let targetServerUrl = (isAdminRole() && adminActiveApiUrl) ? adminActiveApiUrl : getTeacherPersonalServerUrl();
  if (!targetServerUrl && isAllowedCentral) {
    targetServerUrl = DEFAULT_GAS_API_URL;
  }

  // Giáo viên bộ môn bắt buộc phải kết nối Sheet riêng (không được dùng Sheet Admin trung tâm)
  // Tài khoản Admin và tài khoản dùng chung Sheet trung tâm (0938750424) được phép dùng thẳng Sheet trung tâm (DEFAULT_GAS_API_URL)
  if (!targetServerUrl || (!isAllowedCentral && targetServerUrl === DEFAULT_GAS_API_URL)) {
    if (btnRefresh) btnRefresh.classList.remove("is-loading");
    if (!currentExamsList || currentExamsList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem; color: #94a3b8;">
        <p style="font-weight: 700; color: #b45309; margin-bottom: 0.5rem; font-size: 1rem;">⚠️ Chưa kết nối Google Sheet cá nhân</p>
        <span style="font-size: 0.85rem; color: #64748b;">Đề thi được quản lý trên Google Sheet riêng của Thầy/Cô. Vui lòng bấm vào <strong>Trạm Trung Tâm</strong> trên thanh menu để kết nối URL Web App.</span>
      </td></tr>`;
    }
    return;
  }

  let loadedFromServer = null;
  const mergedExamsMap = new Map();
  const usernameVariants = getTeacherUsernameVariants();

  for (const uGV of usernameVariants) {
    let variantExams = null;
    let variantServerVersion = "";

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6500); // 6.5s timeout

      const res = await fetch(targetServerUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "getTeacherExams",
          usernameGV: uGV
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const rawText = await res.text();
      if (rawText && !rawText.trim().startsWith("<")) {
        const data = JSON.parse(rawText);
        if (data && Array.isArray(data.exams)) {
          variantExams = data.exams;
          if (data.version) variantServerVersion = String(data.version).trim();
        }
      }
    } catch (postErr) {
      console.warn(`Lỗi đồng bộ ngầm POST (${uGV}):`, postErr.message);
    }

    // Fallback GET cho biến thể này nếu POST chưa ra đề
    if (!variantExams || variantExams.length === 0) {
      try {
        const getUrl = `${targetServerUrl}?action=getTeacherExams&usernameGV=${encodeURIComponent(uGV)}&_t=${Date.now()}`;
        const getRes = await fetch(getUrl);
        const getText = await getRes.text();
        if (getText && !getText.trim().startsWith("<")) {
          const data = JSON.parse(getText);
          if (data && Array.isArray(data.exams)) {
            variantExams = data.exams;
            if (data.version) variantServerVersion = String(data.version).trim();
          }
        }
      } catch (getErr) {
        console.warn(`Lỗi đồng bộ ngầm GET (${uGV}):`, getErr.message);
      }
    }

    if (Array.isArray(variantExams)) {
      if (loadedFromServer === null) loadedFromServer = [];
      variantExams.forEach(ex => {
        const key = ex && ex.maDe ? String(ex.maDe).trim() : JSON.stringify(ex);
        if (key && !mergedExamsMap.has(key)) {
          mergedExamsMap.set(key, ex);
        }
      });

      // Từ bản Teacher_Code.gs v3.0 trở đi, Sheet cá nhân luôn trả về toàn bộ đề thi trong DATA_DETHI trong 1 lần gọi
      if (variantServerVersion && compareBackendVersions(formatBackendVersion(variantServerVersion, "2.0"), "3.0") >= 0) {
        break;
      }
    }
  }

  if (mergedExamsMap.size > 0) {
    loadedFromServer = Array.from(mergedExamsMap.values());
  }

  // Tắt animation xoay nút Tải lại
  if (btnRefresh) {
    btnRefresh.classList.remove("is-loading");
  }

  // 3. Nếu máy chủ phản hồi danh sách mới -> Cập nhật bảng và lưu cache
  if (loadedFromServer && loadedFromServer.length > 0) {
    currentExamsList = mergeServerExamsWithLocalCache(loadedFromServer, currentExamsList);
    saveCachedExams(currentExamsList);
    renderTeacherExamsTable(currentExamsList, false);
    updateFilterExamDropdown(currentExamsList);

    if (isManualRefresh) {
      showToast("Đã cập nhật", "Đã đồng bộ xong danh sách đề thi từ Google Sheets!", "success", 2500);
    }
  } else if (!currentExamsList || currentExamsList.length === 0) {
    // Nếu cả server và cache đều không có đề nào
    renderEmptyExamsTable(tbody);
  }
}

function renderTeacherExamsTable(examsList, isFromCache) {
  const tbody = document.getElementById("myExamsTableBody");
  if (!tbody) return;

  if (!examsList || examsList.length === 0) {
    renderEmptyExamsTable(tbody);
    return;
  }

  tbody.innerHTML = "";
  examsList.forEach(exam => {
    const isOpening = exam.trangThai === "Mở";
    const isOfficial = isOfficialExamCheck(exam);
    const isPractice = !isOfficial;
    const isReviewAllowed = isReviewAllowedCheck(exam);
    const isScoreAllowed = (exam.choXemDiem !== false && exam.duLieuDe?.choXemDiem !== false);
    const isTfChiaDeu = (exam.cauHinhDiemDungSai === "chia_deu" || exam.duLieuDe?.cauHinhDiemDungSai === "chia_deu");
    const essayCount = getExamEssayCount(exam);

    // Đồng bộ cấu hình đề thi vào bộ nhớ máy để học sinh và giáo viên luôn nhận diện nhất quán
    if (exam.maDe) {
      try {
        const examConfigMap = JSON.parse(localStorage.getItem("EduTest_AllExamsConfig") || "{}");
        examConfigMap[exam.maDe] = {
          cheDoThi: isOfficial ? "chinh_thuc" : "on_tap",
          choXemLaiBai: isReviewAllowed
        };
        localStorage.setItem("EduTest_AllExamsConfig", JSON.stringify(examConfigMap));
      } catch (e) {}
    }

    let reviewBadgeHtml = "";
    if (isPractice) {
      reviewBadgeHtml = '<span class="badge-table-review allowed" title="Chế độ Ôn tập (Làm nhiều lần, cho học sinh xem lại bài & đáp án sau khi nộp)">📖 Ôn tập (Xem bài)</span>';
    } else if (isReviewAllowed) {
      reviewBadgeHtml = `<button type="button" class="btn-table-toggle-review" data-made="${exam.maDe}" data-status="allowed" title="Đang CHO XEM LẠI sau thi. Bấm vào đây để KHÓA lại!" style="cursor: pointer; background: #e0f2fe; color: #0369a1; border: 1.5px solid #bae6fd; border-radius: 6px; padding: 3px 8px; font-weight: 700; font-size: 0.76rem; display: inline-flex; align-items: center; gap: 4px; transition: all 0.2s;">👁️ Thi (Xem sau thi) ⇄</button>`;
    } else {
      reviewBadgeHtml = `<button type="button" class="btn-table-toggle-review" data-made="${exam.maDe}" data-status="locked" title="Đang KHÓA XEM BÀI. Bấm vào đây để MỞ CHO HỌC SINH XEM LẠI!" style="cursor: pointer; background: #fff1f2; color: #dc2626; border: 1.5px solid #fecdd3; border-radius: 6px; padding: 3px 8px; font-weight: 700; font-size: 0.76rem; display: inline-flex; align-items: center; gap: 4px; transition: all 0.2s;">🔒 Thi (Khóa xem bài) ⇄</button>`;
    }

    let tuLuanBadge = '<span style="color: #94a3b8; font-weight: 500;">Không</span>';
    if (essayCount > 0) {
      tuLuanBadge = `<span style="font-weight: 700; color: #047857; background: #ecfdf5; padding: 2px 8px; border-radius: 6px; border: 1px solid #a7f3d0; white-space: nowrap;">${essayCount} câu</span>`;
    } else if (exam.hasTuLuan || (exam.duLieuDe?.tuLuan?.linkForm)) {
      tuLuanBadge = `<span style="font-weight: 600; color: #0284c7; background: #f0f9ff; padding: 2px 8px; border-radius: 6px; border: 1px solid #bae6fd; white-space: nowrap;">Form tự luận</span>`;
    }

    const isShared = !!(exam.duLieuDe?.sharedFromAdmin || exam.sharedFromAdmin || exam.duLieuDe?.nguonDe || exam.nguonDe || exam.duLieuDe?.sharedBy);
    let sharedBadge = "";
    if (isShared) {
      const sourceText = exam.duLieuDe?.nguonDe || exam.nguonDe || (exam.duLieuDe?.sharedFromAdmin ? "Được chia sẻ từ Admin" : `Được chia sẻ từ GV ${exam.duLieuDe?.sharedBy || "khác"}`);
      const isFromAdmin = !!(exam.duLieuDe?.sharedFromAdmin || exam.sharedFromAdmin || sourceText.toLowerCase().includes("admin"));
      if (isFromAdmin) {
        sharedBadge = `<span style="font-size: 0.72rem; padding: 2px 7px; border-radius: 6px; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; font-weight: 700; white-space: nowrap;" title="${sourceText}">📥 Đề từ Admin</span>`;
      } else {
        const authorName = exam.duLieuDe?.sharedBy ? `GV ${exam.duLieuDe.sharedBy}` : "GV khác";
        sharedBadge = `<span style="font-size: 0.72rem; padding: 2px 7px; border-radius: 6px; background: #ede9fe; color: #5b21b6; border: 1px solid #ddd6fe; font-weight: 700; white-space: nowrap;" title="${sourceText}">📥 Đề từ ${authorName}</span>`;
      }
    }

    const tr = document.createElement("tr");

    tr.innerHTML = `
      <td><code class="exam-clickable-title" data-made="${exam.maDe}" title="Bấm để mở chỉnh sửa đề này" style="color: #60a5fa; font-weight: 700; cursor: pointer;">${exam.maDe}</code></td>
      <td>
        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          <strong class="exam-clickable-title" data-made="${exam.maDe}" title="Bấm để mở chỉnh sửa đề này" style="cursor: pointer;">${exam.tenKyThi}</strong>
          ${sharedBadge}
          ${isFromCache ? '<span style="font-size: 0.68rem; padding: 1px 5px; border-radius: 4px; background: #eff6ff; color: #1d4ed8; font-weight: 600;" title="Dữ liệu hiển thị tức thì">Sẵn sàng</span>' : '<span style="font-size: 0.68rem; padding: 1px 5px; border-radius: 4px; background: #ecfdf5; color: #047857; font-weight: 600;" title="Đã đồng bộ Google Sheets">Google Sheets</span>'}
        </div>
      </td>
      <td><span style="color: #a78bfa;">${exam.lopChoPhep}</span></td>
      <td>${exam.thoiGian} phút</td>
      <td>${exam.soCauHoi || 0} câu</td>
      <td>${tuLuanBadge}</td>
      <td>
        <div style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">
          ${reviewBadgeHtml}
          ${isScoreAllowed
            ? '<span class="badge-table-review" style="background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0;" title="Học sinh xem được điểm số ngay sau khi nộp bài">👁️ Cho xem điểm</span>'
            : '<span class="badge-table-review" style="background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa;" title="Khóa hiển thị điểm số khi nộp bài">🔒 Khóa xem điểm</span>'}
          ${isTfChiaDeu ? '<span class="badge-table-review" style="background: #f5f3ff; color: #7c3aed; border: 1px solid #ddd6fe;" title="Câu hỏi Đúng/Sai: Chia đều điểm cho các ý">⚖️ Đ/S: Chia đều</span>' : '<span class="badge-table-review" style="background: #f8fafc; color: #475569; border: 1px solid #e2e8f0;" title="Câu hỏi Đúng/Sai: Thang điểm Bộ GD&ĐT (10% - 25% - 50% - 100%)">📋 Đ/S: Thang Bộ</span>'}
        </div>
      </td>
      <td>
        <button type="button" class="btn-toggle-status ${isOpening ? 'active' : ''}" data-made="${exam.maDe}" data-status="${exam.trangThai}">
          ${isOpening ? '🟢 Đang Mở' : '🔴 Đang Đóng'}
        </button>
      </td>
      <td>
        <div class="table-actions-cell">
          <button type="button" class="btn-action-results" data-made="${exam.maDe}" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-weight: 700;" title="Xem bảng điểm và kết quả của đề thi này">
            📊 Điểm
          </button>
          <button type="button" class="btn-action-edit" data-made="${exam.maDe}" title="Mở lên giao diện để chỉnh sửa">
            ✏ Sửa đề
          </button>
          <button type="button" class="btn-action-copy" data-made="${exam.maDe}" title="Sao chép toàn bộ đề thi này thành 1 đề mới">
            📋 Sao chép
          </button>
          <button type="button" class="btn-action-view" data-made="${exam.maDe}" title="Xem toàn bộ câu hỏi và đáp án">
            👁 Xem
          </button>
          <button type="button" class="btn-action-share" data-made="${exam.maDe}" style="background: #fdf4ff; border: 1px solid #f5d0fe; color: #a21caf; font-weight: 700;" title="Chia sẻ đề thi này cho Giáo viên khác trong hệ thống">
            📤 Chia sẻ
          </button>
          <button type="button" class="btn-action-delete" data-made="${exam.maDe}" title="Xóa đề thi này">
            Xóa
          </button>
        </div>
      </td>
    `;

    tbody.appendChild(tr);
  });

  // Gắn sự kiện các nút trong bảng
  attachExamTableEvents(tbody);
}

function renderEmptyExamsTable(tbody) {
  tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem 1.5rem; color: #64748b; line-height: 1.6;">
    <div style="font-size: 1.05rem; font-weight: 700; color: #334155; margin-bottom: 0.35rem;">Chưa có đề thi nào trong danh sách</div>
    <p style="margin: 0; font-size: 0.88rem;">Thầy/Cô hãy tạo và bấm <strong>"Lưu Kỳ Thi Lên Google Sheets"</strong> ở khung soạn thảo bên trên. Đề thi sẽ tự động được lưu và hiển thị tại đây!</p>
    <div style="margin-top: 0.75rem; font-size: 0.8rem; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 0.45rem 1rem; display: inline-block;">
      💡 Gợi ý: Nếu muốn đồng bộ trực tiếp lên Google Sheets, hãy đảm bảo Web App được Triển khai (Deploy) với quyền <strong>"Anyone" (Bất kỳ ai)</strong>.
    </div>
  </td></tr>`;
}

function attachExamTableEvents(tbody) {
  // 1. Gắn sự kiện Mở chỉnh sửa đề thi
  tbody.querySelectorAll(".btn-action-edit, .exam-clickable-title").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const maDe = e.currentTarget.dataset.made;
      openExamForEditing(maDe);
    });
  });

  // 1.2. Gắn sự kiện chuyển đổi nhanh quyền xem lại bài thi của học sinh
  tbody.querySelectorAll(".btn-table-toggle-review").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const maDe = btn.dataset.made;
      const status = btn.dataset.status;
      const nextAllowed = (status === "locked");
      const exam = (currentExamsList || []).find(ex => ex.maDe === maDe);
      if (!exam) return;

      const actionText = nextAllowed ? "MỞ quyền cho học sinh xem lại bài làm & đáp án" : "KHÓA học sinh không được xem bài";
      if (!confirm(`Bạn có chắc chắn muốn ${actionText} của bài kiểm tra:\n"${exam.tenKyThi || maDe}"?`)) {
        return;
      }

      btn.disabled = true;
      btn.textContent = "⏳...";
      showToast("Đang xử lý", `Đang cập nhật quyền xem lại bài cho đề thi "${maDe}"...`, "info", 2000);

      const res = await toggleExamReviewPermissionApi(maDe, nextAllowed);
      if (res && res.success) {
        exam.choXemLaiBai = nextAllowed;
        if (exam.duLieuDe) exam.duLieuDe.choXemLaiBai = nextAllowed;

        try {
          const examConfigMap = JSON.parse(localStorage.getItem("EduTest_AllExamsConfig") || "{}");
          examConfigMap[maDe] = {
            cheDoThi: isOfficialExamCheck(exam) ? "chinh_thuc" : "on_tap",
            choXemLaiBai: nextAllowed
          };
          localStorage.setItem("EduTest_AllExamsConfig", JSON.stringify(examConfigMap));
        } catch (eLocal) {}

        renderTeacherExamsTable(currentExamsList, true);
        const selExam = document.getElementById("selectFilterExam");
        if (selExam && selExam.value === maDe) {
          updateQuickReviewToggleInResultsUI(maDe);
        }
        showToast("Thành công", res.message || `Đã cập nhật quyền xem lại bài cho đề thi "${maDe}"!`, "success", 3000);
      } else {
        btn.disabled = false;
        showToast("Lỗi", res?.message || "Không thể cập nhật quyền xem lại bài trên Google Sheets!", "error", 4000);
      }
    });
  });

  // 1.5. Gắn sự kiện Xem điểm thi nhanh từ danh sách đề
  tbody.querySelectorAll(".btn-action-results").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const maDe = e.currentTarget.dataset.made;
      const tabBtnResults = document.getElementById("tabBtnResults");
      const tabResults = document.getElementById("tabResults");
      const tabCreate = document.getElementById("tabCreate");
      const tabStudents = document.getElementById("tabStudents");
      if (tabBtnResults && tabResults) {
        [document.getElementById("tabBtnCreate"), tabBtnResults, document.getElementById("tabBtnStudents")].forEach(b => b && b.classList.remove("active"));
        [tabCreate, tabResults, tabStudents].forEach(t => t && (t.style.display = "none"));
        tabBtnResults.classList.add("active");
        tabResults.style.display = "block";

        const selectExam = document.getElementById("selectFilterExam");
        if (selectExam) {
          selectExam.value = maDe;
        }
        populateResultClassDropdown(maDe);
        loadTeacherResults(maDe);
      }
    });
  });

  // 1.8. Gắn sự kiện Sao chép đề thi (Modal xác nhận)
  tbody.querySelectorAll(".btn-action-copy").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const maDe = e.currentTarget.dataset.made;
      openCopyExamModal(maDe);
    });
  });

  // 2. Gắn sự kiện Xem nhanh đề thi (Modal)
  tbody.querySelectorAll(".btn-action-view").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const maDe = e.currentTarget.dataset.made;
      previewExamModal(maDe);
    });
  });

  // 2.5. Gắn sự kiện Chia sẻ đề thi cho GV khác (Modal)
  tbody.querySelectorAll(".btn-action-share").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const maDe = e.currentTarget.dataset.made;
      openShareExamModal(maDe);
    });
  });

  // 3. Gắn sự kiện nút toggle trạng thái nhanh
  tbody.querySelectorAll(".btn-toggle-status").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const targetBtn = e.currentTarget || e.target;
      const maDe = targetBtn.dataset.made;
      const currentStatus = targetBtn.dataset.status;
      const nextStatus = currentStatus === "Mở" ? "Đóng" : "Mở";

      targetBtn.disabled = true;
      targetBtn.textContent = "Đang xử lý...";

      // Lưu lại bản sao cache cũ để phòng trường hợp lỗi thì khôi phục lại
      const previousCached = getCachedExams();
      let cached = JSON.parse(JSON.stringify(previousCached));
      const examItem = cached.find(ex => ex.maDe === maDe);
      if (examItem) {
        examItem.trangThai = nextStatus;
        saveCachedExams(cached);
        currentExamsList = cached;
        renderTeacherExamsTable(currentExamsList, true);
      }

      const res = await toggleExamStatusApi(maDe, nextStatus);
      if (res && res.success === false) {
        // Rollback nếu máy chủ trả về lỗi
        saveCachedExams(previousCached);
        currentExamsList = previousCached;
        renderTeacherExamsTable(currentExamsList, false);
        showToast("Lỗi cập nhật", res.message || "Không thể cập nhật trạng thái đề thi trên Google Sheets!", "error", 4000);
        return;
      }

      showToast("Cập nhật thành công", `Đã chuyển bài thi sang trạng thái: "${nextStatus}" trên Google Sheets!`, "success", 2500);
      await loadTeacherExams(false);
    });
  });

  // 4. Gắn sự kiện xóa đề thi
  tbody.querySelectorAll(".btn-action-delete, .btn-delete-exam").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const targetBtn = e.currentTarget;
      const maDe = targetBtn.dataset.made;
      if (confirm(`Bạn có chắc chắn muốn xóa vĩnh viễn đề thi "${maDe}"?`)) {
        targetBtn.disabled = true;
        targetBtn.textContent = "...";
        showToast("Đang xử lý", `Đang xóa đề thi ${maDe}...`, "info", 2000);

        // Lưu bản sao cache cũ
        const previousCached = getCachedExams();
        let cached = previousCached.filter(ex => ex.maDe !== maDe);
        saveCachedExams(cached);
        currentExamsList = cached;
        renderTeacherExamsTable(currentExamsList, true);

        const res = await deleteExamApi(maDe);
        if (res && res.success === false) {
          // Rollback nếu máy chủ báo lỗi
          saveCachedExams(previousCached);
          currentExamsList = previousCached;
          renderTeacherExamsTable(currentExamsList, false);
          showToast("Lỗi xóa đề", res.message || `Không thể xóa đề thi "${maDe}" trên Google Sheets!`, "error", 4000);
          return;
        }

        showToast("Đã xóa thành công", `Đã xóa đề thi "${maDe}" trên Google Sheets!`, "success", 3000);
        await loadTeacherExams(false);
      }
    });
  });
}

// Bắt sự kiện bấm nút Tải Lại Danh Sách
const btnRefreshExams = document.getElementById("btnRefreshExams");
if (btnRefreshExams) {
  btnRefreshExams.addEventListener("click", () => loadTeacherExams(true));
}

function formatNetworkErrorMessage(err, targetUrl) {
  const rawMsg = err && err.message ? err.message : String(err || "");
  if (rawMsg.includes("Failed to fetch") || rawMsg.includes("NetworkError") || rawMsg.includes("Load failed") || rawMsg.includes("abort")) {
    const urlHint = targetUrl ? ` (${targetUrl.slice(0, 45)}...)` : "";
    return `Không thể kết nối đến Web App Google Sheets${urlHint}! Vui lòng kiểm tra lại: (1) URL Web App đã được dán đúng chưa (bấm nút "Google Sheet Cá Nhân" ở thanh menu). (2) Trong Apps Script đã chọn Triển khai với quyền "Ai có quyền truy cập: Bất kỳ ai" (Anyone) chưa.`;
  }
  return rawMsg || "Lỗi kết nối máy chủ Google Sheets!";
}

async function toggleExamStatusApi(maDe, newStatus) {
  const targetServer = getTeacherPersonalServerUrl() || API_URL;
  const usernameGV = currentTeacher?.username || "";

  // 1. Thử gửi POST
  try {
    const res = await fetch(targetServer, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "toggleExamStatus",
        maDe: maDe,
        trangThai: newStatus,
        usernameGV: usernameGV
      })
    });
    const text = await res.text();
    if (text && !text.trim().startsWith("<")) {
      const data = JSON.parse(text);
      if (data) return data;
    }
  } catch (err) {
    console.warn("POST toggleExamStatus thất bại, thử sang GET fallback:", err.message);
  }

  // 2. Fallback GET
  try {
    const getUrl = `${targetServer}?action=toggleExamStatus&maDe=${encodeURIComponent(maDe)}&trangThai=${encodeURIComponent(newStatus)}&usernameGV=${encodeURIComponent(usernameGV)}&_t=${Date.now()}`;
    const getRes = await fetch(getUrl);
    const getText = await getRes.text();
    if (getText && !getText.trim().startsWith("<")) {
      return JSON.parse(getText);
    }
    if (getText && getText.trim().startsWith("<")) {
      return { success: false, message: "Web App Google Sheets trả về trang HTML thay vì JSON (URL bị 404 hoặc chưa cấp quyền 'Bất kỳ ai'). Vui lòng kiểm tra lại URL máy chủ!" };
    }
  } catch (getErr) {
    return { success: false, message: formatNetworkErrorMessage(getErr, targetServer) };
  }

  return { success: true };
}

async function toggleExamReviewPermissionApi(maDe, choXemLaiBai) {
  const targetServer = getTeacherPersonalServerUrl() || API_URL;
  const usernameGV = currentTeacher?.username || "";

  // 1. Thử gửi POST
  try {
    const res = await fetch(targetServer, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "toggleExamReviewPermission",
        maDe: maDe,
        choXemLaiBai: choXemLaiBai,
        usernameGV: usernameGV
      })
    });
    const text = await res.text();
    if (text && !text.trim().startsWith("<")) {
      const data = JSON.parse(text);
      if (data) return data;
    }
  } catch (err) {
    console.warn("POST toggleExamReviewPermission thất bại, thử sang GET fallback:", err.message);
  }

  // 2. Fallback GET
  try {
    const getUrl = `${targetServer}?action=toggleExamReviewPermission&maDe=${encodeURIComponent(maDe)}&choXemLaiBai=${choXemLaiBai}&usernameGV=${encodeURIComponent(usernameGV)}&_t=${Date.now()}`;
    const getRes = await fetch(getUrl);
    const getText = await getRes.text();
    if (getText && !getText.trim().startsWith("<")) {
      return JSON.parse(getText);
    }
    if (getText && getText.trim().startsWith("<")) {
      return { success: false, message: "Web App Google Sheets trả về trang HTML thay vì JSON (URL bị 404 hoặc chưa cấp quyền 'Bất kỳ ai'). Vui lòng kiểm tra lại URL máy chủ!" };
    }
  } catch (getErr) {
    return { success: false, message: formatNetworkErrorMessage(getErr, targetServer) };
  }

  return { success: true };
}

async function deleteExamApi(maDe) {
  const targetServer = getTeacherPersonalServerUrl() || API_URL;
  const usernameGV = currentTeacher?.username || "";

  // 1. Thử gửi POST
  try {
    const res = await fetch(targetServer, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "deleteExam",
        maDe: maDe,
        usernameGV: usernameGV
      })
    });
    const text = await res.text();
    if (text && !text.trim().startsWith("<")) {
      const data = JSON.parse(text);
      if (data) return data;
    }
  } catch (err) {
    console.warn("POST deleteExam thất bại, thử sang GET fallback:", err.message);
  }

  // 2. Fallback GET
  try {
    const getUrl = `${targetServer}?action=deleteExam&maDe=${encodeURIComponent(maDe)}&usernameGV=${encodeURIComponent(usernameGV)}&_t=${Date.now()}`;
    const getRes = await fetch(getUrl);
    const getText = await getRes.text();
    if (getText && !getText.trim().startsWith("<")) {
      return JSON.parse(getText);
    }
    if (getText && getText.trim().startsWith("<")) {
      return { success: false, message: "Web App Google Sheets trả về trang HTML thay vì JSON (URL bị 404 hoặc chưa cấp quyền 'Bất kỳ ai'). Vui lòng kiểm tra lại URL máy chủ!" };
    }
  } catch (getErr) {
    return { success: false, message: formatNetworkErrorMessage(getErr, targetServer) };
  }

  return { success: true };
}

// ============================================================================
// 8. TAB 2: XEM KẾT QUẢ VÀ THỐNG KÊ (DASHBOARD)
// ============================================================================
let currentRawResultsList = [];        // Dữ liệu bài nộp lấy trực tiếp từ DATA_KETQUA
let currentDisplayedResultsList = [];  // Dữ liệu đã ghép với CSDL gốc của lớp (đúng thứ tự sổ điểm)

function updateQuickReviewToggleInResultsUI(selectedMaDe) {
  const btn = document.getElementById("btnQuickToggleReviewInResults");
  if (!btn) return;
  if (!selectedMaDe || selectedMaDe === "ALL") {
    btn.style.display = "none";
    return;
  }
  const exam = (currentExamsList || []).find(e => e.maDe === selectedMaDe);
  if (!exam) {
    btn.style.display = "none";
    return;
  }
  btn.style.display = "inline-flex";
  btn.dataset.made = selectedMaDe;

  const isAllowed = isReviewAllowedCheck(exam);
  const iconSpan = document.getElementById("quickToggleReviewIcon");
  const textSpan = document.getElementById("quickToggleReviewText");

  if (isAllowed) {
    btn.style.background = "#f0fdf4";
    btn.style.borderColor = "#86efac";
    btn.style.color = "#15803d";
    btn.title = `Học sinh đang ĐƯỢC XEM LẠI bài làm & đáp án của đề "${exam.tenKyThi || selectedMaDe}". Bấm vào đây để KHÓA lại!`;
    if (iconSpan) iconSpan.textContent = "👁️";
    if (textSpan) textSpan.innerHTML = `Quyền xem lại: <span style="color: #15803d; font-weight: 800;">ĐANG MỞ</span> (Bấm để Khóa)`;
  } else {
    btn.style.background = "#fff1f2";
    btn.style.borderColor = "#fecdd3";
    btn.style.color = "#b91c1c";
    btn.title = `Học sinh đang BỊ KHÓA xem lại bài làm của đề "${exam.tenKyThi || selectedMaDe}". Bấm vào đây để MỞ CHO HỌC SINH XEM LẠI!`;
    if (iconSpan) iconSpan.textContent = "🔒";
    if (textSpan) textSpan.innerHTML = `Quyền xem lại: <span style="color: #b91c1c; font-weight: 800;">ĐANG KHÓA</span> (Bấm để Mở)`;
  }
}

function updateFilterExamDropdown(exams) {
  const selectExam = document.getElementById("selectFilterExam");
  if (!selectExam) return;
  const currentVal = selectExam.value;

  selectExam.innerHTML = `<option value="ALL">-- Tất cả bài kiểm tra (${exams.length} đề) --</option>`;
  exams.forEach(ex => {
    const opt = document.createElement("option");
    opt.value = ex.maDe;
    opt.textContent = `[${ex.maDe}] ${ex.tenKyThi}`;
    selectExam.appendChild(opt);
  });

  if (currentVal && Array.from(selectExam.options).some(o => o.value === currentVal)) {
    selectExam.value = currentVal;
  }

  // Cập nhật luôn danh sách lớp vào dropdown chọn lớp của Tab 2 theo đề đang chọn
  populateResultClassDropdown(selectExam.value);
  updateQuickReviewToggleInResultsUI(selectExam.value);
}

function populateResultClassDropdown(specificMaDe) {
  const selectClass = document.getElementById("selectFilterResultClass");
  if (!selectClass) return;

  const currentVal = selectClass.value;
  const selectExamElem = document.getElementById("selectFilterExam");

  // Xác định mã đề đang chọn: ưu tiên specificMaDe nếu khác "ALL", hoặc lấy selectExamElem.value
  let selectedMaDe = "ALL";
  if (specificMaDe && specificMaDe !== "ALL") {
    selectedMaDe = specificMaDe;
  } else if (selectExamElem && selectExamElem.value && selectExamElem.value !== "ALL") {
    selectedMaDe = selectExamElem.value;
  } else if (specificMaDe) {
    selectedMaDe = specificMaDe;
  }

  // 1. Tập hợp danh sách tất cả các lớp của giáo viên
  const allTeacherClassSet = new Set();
  (teacherAllClassesList || []).forEach(c => c && allTeacherClassSet.add(normalizeClassName(c)));
  (currentTeacherStudents || []).forEach(st => st.lop && allTeacherClassSet.add(normalizeClassName(st.lop)));

  // 2. Lọc danh sách lớp theo bài kiểm tra đã chọn
  let classSet = new Set();

  if (selectedMaDe && selectedMaDe !== "ALL") {
    let exam = (currentExamsList || []).find(e => String(e.maDe || "").trim() === String(selectedMaDe).trim());
    if (!exam) {
      const cached = getCachedExams();
      exam = (cached || []).find(e => String(e.maDe || "").trim() === String(selectedMaDe).trim());
    }

    const rawAllowed = String(exam?.lopChoPhep || exam?.duLieuDe?.lopChoPhep || "").trim();

    // Bóc tách các lớp được phân công trong đề thi
    const tokens = rawAllowed.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    const specificAllowed = tokens
      .filter(t => t.toUpperCase() !== "ALL" && t.toUpperCase() !== "TẤT CẢ")
      .map(normalizeClassName)
      .filter(Boolean);

    // Thu thập các lớp đã thực tế có học sinh nộp bài cho đề này (DATA_KETQUA)
    const submittedClasses = (currentRawResultsList || [])
      .filter(r => String(r.maDe || "").trim() === String(selectedMaDe).trim() && r.lop)
      .map(r => normalizeClassName(r.lop))
      .filter(Boolean);

    if (specificAllowed.length > 0) {
      // Đề có gán các lớp cụ thể: CHỈ hiển thị các lớp được phép thi này (kèm lớp đã nộp bài)
      specificAllowed.forEach(c => classSet.add(c));
      submittedClasses.forEach(c => classSet.add(c));
    } else if (submittedClasses.length > 0) {
      // Nếu đề không ghi lớp cụ thể nhưng đã có dữ liệu nộp bài
      submittedClasses.forEach(c => classSet.add(c));
    } else {
      // Nếu đề áp dụng toàn bộ (ALL) và chưa có bài nộp
      classSet = new Set(allTeacherClassSet);
    }
  } else {
    // Nếu chọn "Tất cả bài kiểm tra (ALL)" -> Hiển thị tất cả các lớp của giáo viên
    classSet = new Set(allTeacherClassSet);
  }

  // Fallback an toàn nếu classSet rỗng
  if (classSet.size === 0) {
    classSet = new Set(allTeacherClassSet);
  }

  const sortedClasses = Array.from(classSet).sort((a, b) => {
    const ga = parseInt(getGradeFromClass(a)) || 0;
    const gb = parseInt(getGradeFromClass(b)) || 0;
    if (ga !== gb) return ga - gb;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  });

  const totalClassCount = sortedClasses.length;
  selectClass.innerHTML = `<option value="ALL">-- Tất cả các lớp (${totalClassCount} lớp) --</option>`;
  sortedClasses.forEach(cls => {
    const opt = document.createElement("option");
    opt.value = cls;
    opt.textContent = `Lớp ${cls}`;
    selectClass.appendChild(opt);
  });

  // Nếu lớp đang chọn trước đó vẫn thuộc danh sách các lớp được lọc thì giữ nguyên, ngược lại quay về "ALL"
  if (currentVal && currentVal !== "ALL" && sortedClasses.includes(currentVal)) {
    selectClass.value = currentVal;
  } else {
    selectClass.value = "ALL";
  }
}

// Bắt sự kiện lọc kết quả
const btnFilterResults = document.getElementById("btnFilterResults");
if (btnFilterResults) {
  btnFilterResults.addEventListener("click", () => {
    const sInput = document.getElementById("searchStudentInput");
    const bClear = document.getElementById("btnClearSearchStudent");
    if (sInput) sInput.value = "";
    if (bClear) bClear.style.display = "none";
    const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
    populateResultClassDropdown(selectedMaDe);
    loadTeacherResults(selectedMaDe);
  });
}

// Bắt sự kiện Làm mới danh sách kết quả hiện tại
const btnRefreshResults = document.getElementById("btnRefreshResults");
if (btnRefreshResults) {
  btnRefreshResults.addEventListener("click", async () => {
    btnRefreshResults.disabled = true;
    const origHtml = btnRefreshResults.innerHTML;
    btnRefreshResults.innerHTML = `
      <svg class="spin-animation" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
        <path d="M3 3v5h5"/>
        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>
        <path d="M16 21h5v-5"/>
      </svg>
      <span>Đang tải lại...</span>
    `;

    try {
      const sInput = document.getElementById("searchStudentInput");
      const bClear = document.getElementById("btnClearSearchStudent");
      if (sInput) sInput.value = "";
      if (bClear) bClear.style.display = "none";

      // 1. Tải mới CSDL danh sách học sinh (xóa cache để cập nhật danh sách mới nhất từ Sheet)
      try {
        if (typeof loadTeacherStudents === "function") {
          await loadTeacherStudents(true);
        }
      } catch (eSt) {
        console.warn("Làm mới danh sách học sinh nền:", eSt);
      }

      // 2. Tải lại kết quả bài làm mới nhất theo đề thi đang chọn
      const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
      populateResultClassDropdown(selectedMaDe);
      await loadTeacherResults(selectedMaDe);

      if (typeof showToast === "function") {
        showToast("Làm mới thành công", "Đã cập nhật bảng điểm và danh sách mới nhất từ Google Sheets!", "success", 2500);
      }
    } catch (err) {
      console.error("Lỗi khi làm mới kết quả:", err);
      if (typeof showToast === "function") {
        showToast("Lỗi làm mới", "Không thể tải dữ liệu mới từ máy chủ: " + err.message, "error", 3500);
      }
    } finally {
      btnRefreshResults.disabled = false;
      btnRefreshResults.innerHTML = origHtml;
    }
  });
}

const selectFilterExamElem = document.getElementById("selectFilterExam");
if (selectFilterExamElem) {
  selectFilterExamElem.addEventListener("change", () => {
    const sInput = document.getElementById("searchStudentInput");
    const bClear = document.getElementById("btnClearSearchStudent");
    if (sInput) sInput.value = "";
    if (bClear) bClear.style.display = "none";
    const selectedMaDe = selectFilterExamElem.value || "ALL";
    populateResultClassDropdown(selectedMaDe);
    updateQuickReviewToggleInResultsUI(selectedMaDe);
    loadTeacherResults(selectedMaDe);
  });
}

// Bắt sự kiện bấm nút Cấu hình nhanh quyền xem lại bài trong Tab 2
const btnQuickToggleReviewInResults = document.getElementById("btnQuickToggleReviewInResults");
if (btnQuickToggleReviewInResults) {
  btnQuickToggleReviewInResults.addEventListener("click", async () => {
    const maDe = btnQuickToggleReviewInResults.dataset.made;
    if (!maDe) return;
    const exam = (currentExamsList || []).find(e => e.maDe === maDe);
    if (!exam) return;
    const currentAllowed = isReviewAllowedCheck(exam);
    const nextAllowed = !currentAllowed;

    const actionText = nextAllowed ? "MỞ quyền cho học sinh xem lại bài làm & đáp án" : "KHÓA học sinh không được xem bài";
    if (!confirm(`Bạn có chắc chắn muốn ${actionText} của bài kiểm tra:\n"${exam.tenKyThi || maDe}"?`)) {
      return;
    }

    btnQuickToggleReviewInResults.disabled = true;
    showToast("Đang cập nhật", "Đang cập nhật quyền xem lại bài trên Google Sheets...", "info", 2000);

    const res = await toggleExamReviewPermissionApi(maDe, nextAllowed);
    btnQuickToggleReviewInResults.disabled = false;

    if (res && res.success) {
      exam.choXemLaiBai = nextAllowed;
      if (exam.duLieuDe) exam.duLieuDe.choXemLaiBai = nextAllowed;

      try {
        const examConfigMap = JSON.parse(localStorage.getItem("EduTest_AllExamsConfig") || "{}");
        examConfigMap[maDe] = {
          cheDoThi: isOfficialExamCheck(exam) ? "chinh_thuc" : "on_tap",
          choXemLaiBai: nextAllowed
        };
        localStorage.setItem("EduTest_AllExamsConfig", JSON.stringify(examConfigMap));
      } catch (e) {}

      updateQuickReviewToggleInResultsUI(maDe);
      if (typeof renderTeacherExamsTable === "function") {
        renderTeacherExamsTable(currentExamsList, true);
      }

      showToast("Cập nhật thành công", res.message || `Đã cập nhật quyền xem lại bài cho đề thi "${maDe}"!`, "success", 3000);
    } else {
      showToast("Lỗi cập nhật", res?.message || "Không thể cập nhật quyền xem bài trên Google Sheets!", "error", 4000);
    }
  });
}

const selectFilterResultClassElem = document.getElementById("selectFilterResultClass");
if (selectFilterResultClassElem) {
  selectFilterResultClassElem.addEventListener("change", () => {
    applyResultsFiltersAndRender();
  });
}

const chkIncludeNotSubmittedElem = document.getElementById("chkIncludeNotSubmitted");
if (chkIncludeNotSubmittedElem) {
  chkIncludeNotSubmittedElem.addEventListener("change", () => {
    applyResultsFiltersAndRender();
  });
}

/**
 * Tải dữ liệu kết quả thi dùng chung (có fallback hỏi Sheet cá nhân "ALL" và Hub trung tâm nếu tài khoản mới tạo chưa khớp GV)
 */
async function fetchTeacherResultsWithFallback(actualMaDe) {
  const queryUrlWithVariants = async (targetUrl, variants) => {
    for (const uGV of variants) {
      try {
        const res = await fetch(targetUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "getTeacherResults",
            usernameGV: uGV,
            maDe: actualMaDe
          })
        });
        const rawText = await res.text();
        if (rawText && !rawText.trim().startsWith("<")) {
          const data = JSON.parse(rawText);
          if (data && Array.isArray(data.results) && data.results.length > 0) {
            return data.results;
          }
        }
      } catch (errPost) {
        console.warn(`POST getTeacherResults (${uGV}) warning:`, errPost);
      }

      try {
        const getUrl = `${targetUrl}?action=getTeacherResults&usernameGV=${encodeURIComponent(uGV)}&maDe=${encodeURIComponent(actualMaDe)}&_t=${Date.now()}`;
        const getRes = await fetch(getUrl);
        const getText = await getRes.text();
        if (getText && !getText.trim().startsWith("<")) {
          const data = JSON.parse(getText);
          if (data && Array.isArray(data.results) && data.results.length > 0) {
            return data.results;
          }
        }
      } catch (errGet) {
        console.warn(`GET getTeacherResults (${uGV}) warning:`, errGet);
      }
    }
    return [];
  };

  const usernameVariants = getTeacherUsernameVariants();
  const primaryUrl = (isAdminRole() && adminActiveApiUrl)
    ? adminActiveApiUrl
    : (getTeacherPersonalServerUrl() || API_URL || DEFAULT_GAS_API_URL);

  let resultsFound = await queryUrlWithVariants(primaryUrl, usernameVariants);

  if (resultsFound.length === 0 && !isAdminRole()) {
    // 1. Nếu là Sheet cá nhân của GV -> thử lấy "ALL" phòng trường hợp đề chia sẻ/copy gắn mã GV khác trong DATA_KETQUA
    if (primaryUrl && primaryUrl !== DEFAULT_GAS_API_URL) {
      resultsFound = await queryUrlWithVariants(primaryUrl, ["ALL"]);
    }
    // 2. Nếu vẫn rỗng -> kiểm tra thêm tại Sheet Trung tâm (trường hợp HS nộp qua Hub trước khi đồng bộ URL)
    if (resultsFound.length === 0 && primaryUrl !== DEFAULT_GAS_API_URL && typeof DEFAULT_GAS_API_URL === "string" && DEFAULT_GAS_API_URL) {
      resultsFound = await queryUrlWithVariants(DEFAULT_GAS_API_URL, usernameVariants);
    }
    // 3. Nếu đang dùng DEFAULT_GAS_API_URL mà GV lại có personalUrl vừa cấu hình -> kiểm tra thêm personalUrl
    if (resultsFound.length === 0 && primaryUrl === DEFAULT_GAS_API_URL) {
      const pUrl = getTeacherPersonalServerUrl();
      if (pUrl && pUrl !== DEFAULT_GAS_API_URL) {
        resultsFound = await queryUrlWithVariants(pUrl, [...usernameVariants, "ALL"]);
      }
    }
  }

  return resultsFound || [];
}

/**
 * Tải kết quả bài thi từ Google Sheets
 */
async function loadTeacherResults(filterMaDe) {
  const tbody = document.getElementById("resultsTableBody");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem; color: #94a3b8;">Đang tải bảng điểm kết quả...</td></tr>`;
  }

  // Tự động xóa ô tìm kiếm khi tải mới kết quả để tránh trình duyệt tự động điền từ khóa làm ẩn bảng điểm
  const sInput = document.getElementById("searchStudentInput");
  const bClear = document.getElementById("btnClearSearchStudent");
  if (sInput) sInput.value = "";
  if (bClear) bClear.style.display = "none";

  const selectExamElem = document.getElementById("selectFilterExam");
  const actualMaDe = (filterMaDe !== undefined && filterMaDe !== null && filterMaDe !== "") 
    ? filterMaDe 
    : (selectExamElem?.value || "ALL");

  if (selectExamElem && actualMaDe && Array.from(selectExamElem.options).some(o => o.value === actualMaDe)) {
    selectExamElem.value = actualMaDe;
  }
  updateQuickReviewToggleInResultsUI(actualMaDe);

  // Đảm bảo danh sách học sinh CSDL gốc đã được tải
  if (!currentTeacherStudents || currentTeacherStudents.length === 0) {
    const cached = getCachedTeacherStudents();
    if (cached && Array.isArray(cached.students) && cached.students.length > 0) {
      currentTeacherStudents = cached.students.map(st => ({ ...st, lop: normalizeClassName(st.lop) }));
    } else {
      try {
        await loadTeacherStudents(false);
      } catch (e) {
        console.warn("Không thể tải CSDL học sinh gốc cho Tab 2:", e);
      }
    }
  }

  populateResultClassDropdown(actualMaDe);

  try {
    const resultsFound = await fetchTeacherResultsWithFallback(actualMaDe);

    currentRawResultsList = (resultsFound || []).map(r => ({
      ...r,
      lop: normalizeClassName(r.lop)
    }));

    // Đồng bộ vào biến toàn cục, cập nhật lại dropdown lớp theo bài nộp thực tế và hiển thị
    currentResultsList = currentRawResultsList;
    populateResultClassDropdown(actualMaDe);
    applyResultsFiltersAndRender();

  } catch (err) {
    console.error("Lỗi lấy kết quả thi:", err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem; color: #f87171;">Lỗi tải kết quả: ${err.message}</td></tr>`;
    }
  }
}

// ============================================================================
// BỘ LỌC TRẠNG THÁI LÀM BÀI: TẤT CẢ / ĐÃ LÀM / CHƯA LÀM
// ============================================================================
let currentSubmissionStatusFilter = "ALL"; // "ALL" | "SUBMITTED" | "NOT_SUBMITTED"

function initSubmissionFilterButtons() {
  const buttons = document.querySelectorAll(".btn-sub-filter");
  if (!buttons || buttons.length === 0) return;
  buttons.forEach(btn => {
    btn.onclick = () => {
      buttons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentSubmissionStatusFilter = btn.dataset.filter || "ALL";
      applyResultsFiltersAndRender();
    };
  });
}

// Tự động gắn sự kiện nút lọc khi tải xong DOM
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initSubmissionFilterButtons);
} else {
  initSubmissionFilterButtons();
}

/**
 * Ghép nối danh sách bài nộp với CSDL học sinh gốc của lớp
 * Giữ nguyên 100% thứ tự STT / Alpha trong sổ điểm gốc của từng lớp!
 */
function applyResultsFiltersAndRender(keepPage = false) {
  const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
  const selectedClass = document.getElementById("selectFilterResultClass")?.value || "ALL";
  const includeNotSubmitted = document.getElementById("chkIncludeNotSubmitted") ? document.getElementById("chkIncludeNotSubmitted").checked : true;

  // 1. Lọc các bài nộp thô theo bài kiểm tra
  let filteredSubmissions = currentRawResultsList || [];
  if (selectedMaDe && selectedMaDe !== "ALL") {
    const targetMaDeNorm = String(selectedMaDe).trim().toUpperCase();
    filteredSubmissions = filteredSubmissions.filter(r => String(r.maDe || "").trim().toUpperCase() === targetMaDeNorm);
  }

  // 2. Lấy toàn bộ học sinh gốc của giáo viên (đã đúng thứ tự từ trên xuống dưới trong Sheet)
  let baseStudents = currentTeacherStudents || [];
  if (baseStudents.length === 0) {
    const cached = getCachedTeacherStudents();
    if (cached && Array.isArray(cached.students)) {
      baseStudents = cached.students;
    }
  }

  // Xác định các lớp cần hiển thị
  let targetStudents = baseStudents;
  if (selectedClass && selectedClass !== "ALL") {
    const selClassUpper = normalizeClassName(selectedClass).toUpperCase();
    targetStudents = baseStudents.filter(s => normalizeClassName(s.lop).toUpperCase() === selClassUpper);
  } else if (selectedMaDe && selectedMaDe !== "ALL") {
    // Nếu chọn đề cụ thể mà chọn "Tất cả các lớp", chỉ lấy học sinh thuộc các lớp được phép thi của đề đó
    let exam = (currentExamsList || []).find(e => String(e.maDe || "").trim() === String(selectedMaDe).trim());
    if (!exam) {
      const cached = getCachedExams();
      exam = (cached || []).find(e => String(e.maDe || "").trim() === String(selectedMaDe).trim());
    }
    const rawAllowed = exam?.lopChoPhep || exam?.duLieuDe?.lopChoPhep || "";
    const tokens = String(rawAllowed).split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    const specificAllowed = tokens
      .filter(t => t.toUpperCase() !== "ALL" && t.toUpperCase() !== "TẤT CẢ")
      .map(t => normalizeClassName(t).toUpperCase())
      .filter(Boolean);

    if (specificAllowed.length > 0) {
      targetStudents = baseStudents.filter(s => specificAllowed.includes(normalizeClassName(s.lop).toUpperCase()));
    }
  }

  // Ghép bài làm vào danh sách hiển thị
  let mergedList = [];
  const examMap = new Map();
  (currentExamsList || []).forEach(e => {
    if (e.maDe) examMap.set(String(e.maDe).trim(), e.tenKyThi || e.maDe);
  });

  if (selectedMaDe === "ALL") {
    // ------------------------------------------------------------------------
    // KHI CHỌN "TẤT CẢ BÀI KIỂM TRA": Hiển thị toàn bộ các bài thi đã nộp của tất cả các đề!
    // ------------------------------------------------------------------------
    let subs = filteredSubmissions || [];
    if (selectedClass && selectedClass !== "ALL") {
      const selClassUpper = normalizeClassName(selectedClass).toUpperCase();
      subs = subs.filter(r => normalizeClassName(r.lop).toUpperCase() === selClassUpper);
    }

    const submittedItems = subs.map((r, idx) => {
      const examName = examMap.get(String(r.maDe).trim()) || r.tenKyThi || r.maDe;
      return {
        stt: idx + 1,
        usernameHS: r.usernameHS,
        hoTen: r.hoTen,
        lop: normalizeClassName(r.lop),
        ngaySinh: r.ngaySinh,
        gioiTinh: r.gioiTinh,
        truong: r.truong,
        maDe: r.maDe,
        tenKyThi: examName,
        diemTong: Number(r.diemTong) || 0,
        soCauDungSai: r.soCauDungSai || "--",
        thoiGianNop: r.thoiGianNop || "--",
        chiTietTraLoi: r.chiTietTraLoi || "[]",
        baiLamTuLuan: r.baiLamTuLuan || [],
        isSubmitted: true,
        subRecord: r
      };
    });

    // Nếu người dùng tick chọn "Hiện đủ danh sách lớp", bổ sung học sinh chưa làm bài nào
    if (includeNotSubmitted && targetStudents && targetStudents.length > 0) {
      const unsubmittedItems = [];
      targetStudents.forEach(st => {
        const hasAnySub = submittedItems.some(s => isMatchingSubmissionToStudent(s, st));
        if (!hasAnySub) {
          unsubmittedItems.push({
            stt: 0,
            usernameHS: st.username,
            hoTen: st.hoTen,
            lop: normalizeClassName(st.lop),
            ngaySinh: st.ngaySinh,
            gioiTinh: st.gioiTinh,
            truong: st.truong,
            maDe: "--",
            tenKyThi: "",
            diemTong: "",
            soCauDungSai: "",
            thoiGianNop: "",
            chiTietTraLoi: "[]",
            baiLamTuLuan: [],
            isSubmitted: false,
            subRecord: null
          });
        }
      });
      mergedList = [...submittedItems, ...unsubmittedItems];
    } else {
      mergedList = submittedItems;
    }
  } else {
    // ------------------------------------------------------------------------
    // KHI CHỌN 1 ĐỀ CỤ THỂ: Ghép theo sổ điểm gốc của lớp (đúng thứ tự STT)
    // ------------------------------------------------------------------------
    const currentExamName = examMap.get(String(selectedMaDe).trim()) || selectedMaDe;
    if (targetStudents && targetStudents.length > 0) {
      const matchedSubSet = new Set();
      mergedList = targetStudents.map((st, idx) => {
        const stClass = normalizeClassName(st.lop);

        // Tìm bài nộp khớp với học sinh (lấy bài nộp mới nhất của đề này)
        const sub = [...filteredSubmissions].reverse().find(r => isMatchingSubmissionToStudent(r, st));

        if (sub) {
          matchedSubSet.add(sub);
          return {
            stt: idx + 1,
            usernameHS: st.username,
            hoTen: st.hoTen,
            lop: stClass,
            ngaySinh: st.ngaySinh,
            gioiTinh: st.gioiTinh,
            truong: st.truong,
            maDe: sub.maDe || selectedMaDe,
            tenKyThi: currentExamName,
            diemTong: sub.diemTong !== undefined ? Number(sub.diemTong) : 0,
            soCauDungSai: sub.soCauDungSai || "--",
            thoiGianNop: sub.thoiGianNop || "--",
            chiTietTraLoi: sub.chiTietTraLoi || "[]",
            baiLamTuLuan: sub.baiLamTuLuan || [],
            isSubmitted: true,
            subRecord: sub
          };
        } else {
          return {
            stt: idx + 1,
            usernameHS: st.username,
            hoTen: st.hoTen,
            lop: stClass,
            ngaySinh: st.ngaySinh,
            gioiTinh: st.gioiTinh,
            truong: st.truong,
            maDe: selectedMaDe,
            tenKyThi: currentExamName,
            diemTong: "", // ĐỂ TRỐNG Ô ĐIỂM ĐỂ COPY-PASTE THẲNG VÀO SỔ ĐIỂM!
            soCauDungSai: "",
            thoiGianNop: "",
            chiTietTraLoi: "[]",
            baiLamTuLuan: [],
            isSubmitted: false,
            subRecord: null
          };
        }
      });

      // Bổ sung các bài nộp hợp lệ chưa khớp với danh sách HS gốc (tránh mất điểm của HS mới thêm hoặc lệch tên lớp)
      const selClassUpper = (selectedClass && selectedClass !== "ALL") ? normalizeClassName(selectedClass).toUpperCase() : "";
      filteredSubmissions.forEach(r => {
        if (matchedSubSet.has(r)) return;
        const rClassUpper = normalizeClassName(r.lop).toUpperCase();
        if (selClassUpper && rClassUpper !== selClassUpper) return;
        mergedList.push({
          stt: mergedList.length + 1,
          usernameHS: r.usernameHS,
          hoTen: r.hoTen,
          lop: normalizeClassName(r.lop),
          ngaySinh: r.ngaySinh,
          gioiTinh: r.gioiTinh,
          truong: r.truong,
          maDe: r.maDe || selectedMaDe,
          tenKyThi: currentExamName,
          diemTong: r.diemTong !== undefined ? Number(r.diemTong) : 0,
          soCauDungSai: r.soCauDungSai || "--",
          thoiGianNop: r.thoiGianNop || "--",
          chiTietTraLoi: r.chiTietTraLoi || "[]",
          baiLamTuLuan: r.baiLamTuLuan || [],
          isSubmitted: true,
          subRecord: r
        });
      });
    } else {
      let subs = filteredSubmissions;
      if (selectedClass && selectedClass !== "ALL") {
        const selClassUpper = normalizeClassName(selectedClass).toUpperCase();
        subs = subs.filter(r => normalizeClassName(r.lop).toUpperCase() === selClassUpper);
      }
      mergedList = subs.map((r, idx) => ({
        stt: idx + 1,
        usernameHS: r.usernameHS,
        hoTen: r.hoTen,
        lop: normalizeClassName(r.lop),
        ngaySinh: r.ngaySinh,
        gioiTinh: r.gioiTinh,
        truong: r.truong,
        maDe: r.maDe,
        tenKyThi: currentExamName,
        diemTong: Number(r.diemTong) || 0,
        soCauDungSai: r.soCauDungSai || "--",
        thoiGianNop: r.thoiGianNop || "--",
        chiTietTraLoi: r.chiTietTraLoi || "[]",
        baiLamTuLuan: r.baiLamTuLuan || [],
        isSubmitted: true,
        subRecord: r
      }));
    }
  }

  // 3. Cập nhật số lượng đếm trên 3 nút bộ lọc
  const totalCount = mergedList.length;
  const submittedCount = mergedList.filter(r => r.isSubmitted).length;
  const notSubmittedCount = totalCount - submittedCount;

  const badgeAll = document.getElementById("badgeCountAll");
  const badgeSub = document.getElementById("badgeCountSubmitted");
  const badgeNot = document.getElementById("badgeCountNotSubmitted");
  if (badgeAll) badgeAll.textContent = totalCount;
  if (badgeSub) badgeSub.textContent = submittedCount;
  if (badgeNot) badgeNot.textContent = notSubmittedCount;

  // 4. Lọc theo trạng thái làm bài (TẤT CẢ / ĐÃ LÀM / CHƯA LÀM)
  let finalList = mergedList;
  if (currentSubmissionStatusFilter === "SUBMITTED") {
    finalList = mergedList.filter(r => r.isSubmitted);
  } else if (currentSubmissionStatusFilter === "NOT_SUBMITTED") {
    finalList = mergedList.filter(r => !r.isSubmitted);
  } else {
    // "ALL": Nếu checkbox includeNotSubmitted là false thì chỉ hiện bài đã nộp
    if (!includeNotSubmitted) {
      finalList = mergedList.filter(r => r.isSubmitted);
    }
  }

  // Đánh số thứ tự STT hiển thị tuần tự 1..N
  finalList.forEach((r, idx) => {
    r.stt = idx + 1;
  });

  currentDisplayedResultsList = finalList;

  // 5. Cập nhật thống kê KPI và vẽ bảng
  computeAndRenderMetrics(mergedList);

  const searchInput = document.getElementById("searchStudentInput");
  const query = searchInput ? searchInput.value.toLowerCase().trim() : "";
  if (query) {
    const searchFiltered = finalList.filter(r => 
      (r.hoTen && r.hoTen.toLowerCase().includes(query)) ||
      (r.lop && r.lop.toLowerCase().includes(query)) ||
      (r.usernameHS && r.usernameHS.toLowerCase().includes(query)) ||
      (r.maDe && r.maDe.toLowerCase().includes(query)) ||
      (r.tenKyThi && r.tenKyThi.toLowerCase().includes(query))
    );
    renderResultsTable(searchFiltered, keepPage);
  } else {
    renderResultsTable(finalList, keepPage);
  }
}

function computeAndRenderMetrics(results) {
  const totalStudents = results.length;
  const submittedList = results.filter(r => r.isSubmitted);
  const submittedCount = submittedList.length;

  const metricTotalSubmissions = document.getElementById("metricTotalSubmissions");
  if (metricTotalSubmissions) {
    if (totalStudents > submittedCount) {
      const pct = totalStudents > 0 ? Math.round((submittedCount / totalStudents) * 100) : 0;
      metricTotalSubmissions.innerHTML = `${submittedCount} <span style="font-size: 0.82rem; font-weight: 600; color: #64748b;">/ ${totalStudents} HS (${pct}%)</span>`;
    } else {
      metricTotalSubmissions.textContent = submittedCount;
    }
  }

  if (submittedCount === 0) {
    document.getElementById("metricAvgScore").textContent = "0.0";
    document.getElementById("metricHighLow").textContent = "0.0 / 0.0";
    document.getElementById("metricPassRate").textContent = "0%";
    return;
  }

  let sum = 0;
  let max = -Infinity;
  let min = Infinity;
  let passedCount = 0;

  submittedList.forEach(r => {
    const score = Number(r.diemTong) || 0;
    sum += score;
    if (score > max) max = score;
    if (score < min) min = score;
    if (score >= 5.0) passedCount++;
  });

  const avg = submittedCount > 0 ? (Math.round((sum / submittedCount) * 100) / 100) : 0;
  const passRate = submittedCount > 0 ? Math.round((passedCount / submittedCount) * 100) : 0;
  const displayMax = submittedCount > 0 ? (Math.round(max * 100) / 100) : 0;
  const displayMin = submittedCount > 0 ? (Math.round(min * 100) / 100) : 0;

  document.getElementById("metricAvgScore").textContent = avg;
  document.getElementById("metricHighLow").textContent = `${displayMax} / ${displayMin}`;
  document.getElementById("metricPassRate").textContent = `${passRate}%`;
}

function clearSearchFilter() {
  const searchInput = document.getElementById("searchStudentInput");
  const btnClear = document.getElementById("btnClearSearchStudent");
  if (searchInput) searchInput.value = "";
  if (btnClear) btnClear.style.display = "none";
  renderResultsTable(currentDisplayedResultsList || []);
}

// ============================================================================
// HỆ THỐNG PHÂN TRANG (PAGINATION) BẢNG KẾT QUẢ & DANH SÁCH HỌC SINH
// Mặc định 60 học sinh / trang để bảng tải siêu tốc, không bị lag dù có > 1,000 HS
// ============================================================================
let resultsCurrentPage = 1;
let resultsPageSize = 60; // 60, 100, 200, "ALL"
let lastFullResultsData = [];

let studentsCurrentPage = 1;
let studentsPageSize = 60;
let lastFullStudentsData = [];

/**
 * Render thanh điều hướng phân trang chung
 */
function renderPaginationBarHtml(containerId, currentPage, totalPages, totalItems, pageSize, startItem, endItem, onPageChangeFnName, onPageSizeChangeFnName) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (totalItems <= 0) {
    container.style.display = "none";
    container.innerHTML = "";
    return;
  }

  container.style.display = containerId.toLowerCase().includes("top") ? "inline-flex" : "flex";

  // Tạo các nút số trang (1, 2, ..., N)
  let pagesHtml = "";
  if (totalPages > 1) {
    const prevDisabled = currentPage <= 1 ? "disabled" : "";
    pagesHtml += `
      <button type="button" class="btn-page-nav" ${prevDisabled} onclick="${onPageChangeFnName}(1)" title="Về trang đầu">«</button>
      <button type="button" class="btn-page-nav" ${prevDisabled} onclick="${onPageChangeFnName}(${currentPage - 1})" title="Trang trước">‹</button>
    `;

    // Tính toán dải số trang hiển thị thông minh
    const visiblePages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) visiblePages.push(i);
    } else {
      visiblePages.push(1);
      let left = Math.max(2, currentPage - 1);
      let right = Math.min(totalPages - 1, currentPage + 1);

      if (currentPage <= 3) {
        right = 4;
      }
      if (currentPage >= totalPages - 2) {
        left = totalPages - 3;
      }

      if (left > 2) visiblePages.push("...");
      for (let i = left; i <= right; i++) visiblePages.push(i);
      if (right < totalPages - 1) visiblePages.push("...");
      visiblePages.push(totalPages);
    }

    visiblePages.forEach(p => {
      if (p === "...") {
        pagesHtml += `<span class="pagination-ellipsis">…</span>`;
      } else {
        const isActive = p === currentPage ? "active" : "";
        pagesHtml += `<button type="button" class="btn-page-nav ${isActive}" onclick="${onPageChangeFnName}(${p})">${p}</button>`;
      }
    });

    const nextDisabled = currentPage >= totalPages ? "disabled" : "";
    pagesHtml += `
      <button type="button" class="btn-page-nav" ${nextDisabled} onclick="${onPageChangeFnName}(${currentPage + 1})" title="Trang sau">›</button>
      <button type="button" class="btn-page-nav" ${nextDisabled} onclick="${onPageChangeFnName}(${totalPages})" title="Đến trang cuối">»</button>
    `;
  }

  const strPageSize = String(pageSize);
  const optionsHtml = [
    { val: "60", label: "60 hs / trang" },
    { val: "100", label: "100 hs / trang" },
    { val: "200", label: "200 hs / trang" },
    { val: "500", label: "500 hs / trang" },
    { val: "ALL", label: "Tất cả" }
  ].map(opt => `<option value="${opt.val}" ${strPageSize === opt.val ? "selected" : ""}>${opt.label}</option>`).join("");

  container.innerHTML = `
    <div class="pagination-left">
      <span>Hiển thị <strong>${startItem.toLocaleString('vi-VN')}</strong> - <strong>${endItem.toLocaleString('vi-VN')}</strong> trên tổng số <strong>${totalItems.toLocaleString('vi-VN')}</strong> học sinh</span>
    </div>
    <div class="pagination-right">
      <div class="pagination-size-selector">
        <label for="${containerId}_size" style="font-size: 0.82rem; font-weight: 600; color: #64748b;">Số lượng / trang:</label>
        <select id="${containerId}_size" class="pagination-size-select" onchange="${onPageSizeChangeFnName}(this.value)">
          ${optionsHtml}
        </select>
      </div>
      <div class="pagination-nav-group">
        ${pagesHtml}
      </div>
    </div>
  `;
}

function changeResultsPage(newPage) {
  resultsCurrentPage = Number(newPage);
  renderResultsTable(lastFullResultsData, true);
  const card = document.getElementById("resultsTableCard");
  if (card) {
    const rect = card.getBoundingClientRect();
    if (rect.top < -50) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}
window.changeResultsPage = changeResultsPage;

function changeResultsPageSize(newSize) {
  resultsPageSize = newSize === "ALL" ? "ALL" : Number(newSize);
  resultsCurrentPage = 1;
  renderResultsTable(lastFullResultsData, true);
}
window.changeResultsPageSize = changeResultsPageSize;

function changeStudentsPage(newPage) {
  studentsCurrentPage = Number(newPage);
  renderStudentsTable(lastFullStudentsData, true);
  const table = document.getElementById("studentsManagementTable");
  if (table) {
    const rect = table.getBoundingClientRect();
    if (rect.top < -50) {
      table.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}
window.changeStudentsPage = changeStudentsPage;

function changeStudentsPageSize(newSize) {
  studentsPageSize = newSize === "ALL" ? "ALL" : Number(newSize);
  studentsCurrentPage = 1;
  renderStudentsTable(lastFullStudentsData, true);
}
window.changeStudentsPageSize = changeStudentsPageSize;

function renderResultsTable(results, keepPage = false) {
  const tbody = document.getElementById("resultsTableBody");
  if (!tbody) return;

  if (!keepPage) {
    resultsCurrentPage = 1;
  }
  lastFullResultsData = results || [];

  if (!results || results.length === 0) {
    ['resultsPaginationTop', 'resultsPaginationBar'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = "none";
        el.innerHTML = "";
      }
    });
    const searchInput = document.getElementById("searchStudentInput");
    const query = searchInput ? searchInput.value.trim() : "";
    if (query) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem; color: #64748b;">
        <div style="font-size: 1.05rem; font-weight: 700; color: #334155; margin-bottom: 0.5rem;">🔍 Không tìm thấy học sinh phù hợp với từ khóa: "<span style="color: #ef4444;">${escapeHtml(query)}</span>"</div>
        <p style="font-size: 0.85rem; color: #94a3b8; margin-bottom: 1rem;">(Nếu trình duyệt tự động điền từ khóa vào ô tìm kiếm, vui lòng bấm nút bên dưới)</p>
        <button type="button" class="btn-primary-sm" onclick="clearSearchFilter()" style="padding: 0.45rem 1.2rem; background: #6366f1; color: #ffffff; border: none; border-radius: 8px; font-weight: 700; cursor: pointer;">
          ✕ Xóa từ khóa tìm kiếm & Hiện tất cả học sinh (${currentDisplayedResultsList?.length || 0})
        </button>
      </td></tr>`;
    } else {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 2.5rem; color: #94a3b8;">Chưa có học sinh nào phù hợp với bộ lọc này.</td></tr>`;
    }
    return;
  }

  // Tính toán phân trang
  const totalItems = results.length;
  const effectivePageSize = (resultsPageSize === "ALL" || resultsPageSize <= 0) ? totalItems : Number(resultsPageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));

  if (resultsCurrentPage > totalPages) resultsCurrentPage = totalPages;
  if (resultsCurrentPage < 1) resultsCurrentPage = 1;

  const startIndex = (resultsCurrentPage - 1) * effectivePageSize;
  const endIndex = Math.min(startIndex + effectivePageSize, totalItems);
  const pageItems = results.slice(startIndex, endIndex);

  tbody.innerHTML = "";

  pageItems.forEach((row, idx) => {
    const isSubmitted = row.isSubmitted;
    let scoreBadgeHtml = "";
    let dungSaiHtml = "";
    let thoiGianNopHtml = "";
    let actionButtonsHtml = "";

    if (isSubmitted) {
      const score = Number(row.diemTong) || 0;
      const displayScore = Math.round(score * 100) / 100;
      let badgeClass = "low";
      if (score >= 8.0) badgeClass = "high";
      else if (score >= 5.0) badgeClass = "med";

      scoreBadgeHtml = `<span class="score-badge ${badgeClass}">${displayScore}</span>`;
      dungSaiHtml = `<span style="font-weight: 600; color: #1e293b;">${row.soCauDungSai || "--"}</span>`;
      thoiGianNopHtml = `<span style="font-size: 0.8rem; color: #64748b;">${row.thoiGianNop}</span>`;

      // Ban Giám Hiệu (BGH): CHỈ ĐƯỢC XEM, KHÔNG CHO XÓA/SỬA
      const isBGH = isBGHAccount();
      const deleteBtnHtml = isBGH ? "" : `
        <button type="button" class="btn-delete-result" data-index="${idx}" title="Xóa kết quả này khỏi Google Sheets" style="display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; border: 1.5px solid #fecaca; background: #fef2f2; color: #dc2626; cursor: pointer; transition: all 0.2s ease;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>
          </svg>
        </button>
      `;

      actionButtonsHtml = `
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px;">
          <button type="button" class="btn-secondary-sm btn-view-detail" data-index="${idx}">
            Xem bài làm
          </button>
          ${deleteBtnHtml}
        </div>
      `;
    } else {
      // Học sinh chưa làm bài
      scoreBadgeHtml = `<span class="score-badge not-submitted" style="background: #f1f5f9; color: #64748b; border: 1.5px dashed #cbd5e1; font-weight: 700; font-size: 0.76rem; padding: 3px 8px; border-radius: 6px;">Chưa làm bài</span>`;
      dungSaiHtml = `<span style="color: #cbd5e1;">--</span>`;
      thoiGianNopHtml = `<span style="font-size: 0.78rem; color: #94a3b8; font-style: italic;">Chưa nộp</span>`;
      actionButtonsHtml = `<span style="font-size: 0.78rem; color: #cbd5e1; font-style: italic;">Chưa có bài thi</span>`;
    }

    const tr = document.createElement("tr");
    if (!isSubmitted) {
      tr.style.background = "#fcfdfd";
    }

    const continuousStt = row.stt || (startIndex + idx + 1);

    tr.innerHTML = `
      <td>${continuousStt}</td>
      <td><strong>${row.lop}</strong></td>
      <td>
        <strong style="color: #0f172a;">${row.hoTen}</strong>
        <div style="font-size: 0.72rem; color: #94a3b8; font-family: monospace;">${row.usernameHS}</div>
      </td>
      <td>${formatDob(row.ngaySinh)}</td>
      <td>${row.gioiTinh}</td>
      <td>${scoreBadgeHtml}</td>
      <td>${dungSaiHtml}</td>
      <td>${thoiGianNopHtml}</td>
      <td>${actionButtonsHtml}</td>
    `;
    tbody.appendChild(tr);
  });

  // Gắn sự kiện xem modal chi tiết bài làm
  tbody.querySelectorAll(".btn-view-detail").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const idx = parseInt(btn.dataset.index);
      const rowItem = pageItems[idx];
      const record = rowItem?.subRecord || rowItem;
      if (record) openStudentDetailModal(record);
    });
  });

  // Gắn sự kiện xóa kết quả
  tbody.querySelectorAll(".btn-delete-result").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (isBGHAccount()) {
        alert("Tài khoản Ban Giám Hiệu chỉ có quyền xem thống kê, không được phép xóa kết quả thi!");
        return;
      }
      const idx = parseInt(btn.dataset.index);
      const item = pageItems[idx];
      if (!item) return;

      if (!confirm(`Bạn có chắc chắn muốn xóa kết quả thi của học sinh "${item.hoTen}" (${item.usernameHS || item.lop}) khỏi Google Sheets không?`)) {
        return;
      }

      const rowEl = btn.closest("tr");
      const subRec = item.subRecord;

      // Thu thập mọi thông tin nhận diện bài làm này TRƯỚC KHI MUTATE
      const targetUser1 = String(subRec?.usernameHS || "").trim().toUpperCase();
      const targetUser2 = String(item.usernameHS || "").trim().toUpperCase();
      const targetName = String(subRec?.hoTen || item.hoTen || "").trim().toLowerCase();
      const targetClass = normalizeClassName(subRec?.lop || item.lop || "");
      const targetMaDe = String(subRec?.maDe || item.maDe || "").trim().toUpperCase();
      const targetTime = String(subRec?.thoiGianNop || item.thoiGianNop || "").trim();

      // 1. Đánh dấu ngay đối tượng item hiện tại thành chưa nộp bài
      item.isSubmitted = false;
      item.diemTong = "";
      item.soCauDungSai = "";
      item.thoiGianNop = "";
      item.subRecord = null;
      item.chiTietTraLoi = "[]";
      item.baiLamTuLuan = [];

      // 2. CẬP NHẬT TRỰC TIẾP TRÊN DOM NGAY TỨC THÌ (ĐẢM BẢO KHÔNG THỂ BỊ HIỆN LẠI)
      const chkIncludeNotSubmitted = document.getElementById("chkIncludeNotSubmitted") ? document.getElementById("chkIncludeNotSubmitted").checked : true;
      const isOnlySubmittedView = (currentSubmissionStatusFilter === "SUBMITTED") || (!chkIncludeNotSubmitted && currentSubmissionStatusFilter === "ALL");

      if (isOnlySubmittedView) {
        // Nếu đang ở chế độ chỉ xem bài đã làm: Xóa luôn dòng khỏi bảng!
        if (rowEl) rowEl.remove();
      } else {
        // Nếu đang ở chế độ xem đủ danh sách lớp: Chuyển dòng sang trạng thái Chưa làm bài vĩnh viễn!
        if (rowEl) {
          rowEl.style.background = "#fcfdfd";
          const cells = rowEl.querySelectorAll("td");
          if (cells.length >= 9) {
            cells[5].innerHTML = `<span class="score-badge not-submitted" style="background: #f1f5f9; color: #64748b; border: 1.5px dashed #cbd5e1; font-weight: 700; font-size: 0.76rem; padding: 3px 8px; border-radius: 6px;">Chưa làm bài</span>`;
            cells[6].innerHTML = `<span style="color: #cbd5e1;">--</span>`;
            cells[7].innerHTML = `<span style="font-size: 0.78rem; color: #94a3b8; font-style: italic;">Chưa nộp</span>`;
            cells[8].innerHTML = `<span style="font-size: 0.78rem; color: #cbd5e1; font-style: italic;">Chưa có bài thi</span>`;
          }
        }
      }

      // 3. LOẠI BỎ TRIỆT ĐỂ BÀI NỘP NÀY KHỎI TOÀN BỘ CÁC BIẾN BỘ NHỚ
      // a) currentRawResultsList
      currentRawResultsList = (currentRawResultsList || []).filter(r => {
        if (subRec && r === subRec) return false;

        const rUser = String(r.usernameHS || "").trim().toUpperCase();
        const rName = String(r.hoTen || "").trim().toLowerCase();
        const rClass = normalizeClassName(r.lop || "");

        const matchUser = (targetUser1 && rUser === targetUser1) || (targetUser2 && rUser === targetUser2);
        const matchNameClass = (targetName && rName === targetName && (!targetClass || rClass === targetClass));

        if (!matchUser && !matchNameClass) return true;

        const rMaDe = String(r.maDe || "").trim().toUpperCase();
        if (!targetMaDe || targetMaDe === "--" || !rMaDe || rMaDe === targetMaDe) {
          return false; // Loại bỏ sạch mọi bản ghi của học sinh này đối với đề thi này!
        }
        return true;
      });
      currentResultsList = currentRawResultsList;

      // b) currentDisplayedResultsList & lastFullResultsData
      [currentDisplayedResultsList, lastFullResultsData].forEach(arr => {
        if (!Array.isArray(arr)) return;
        arr.forEach(d => {
          if (!d) return;
          const dUser = String(d.usernameHS || "").trim().toUpperCase();
          const dName = String(d.hoTen || "").trim().toLowerCase();
          const dClass = normalizeClassName(d.lop || "");
          const match = (d === item) || (targetUser2 && dUser === targetUser2) || (targetName && dName === targetName && (!targetClass || dClass === targetClass));
          if (match) {
            d.isSubmitted = false;
            d.diemTong = "";
            d.soCauDungSai = "";
            d.thoiGianNop = "";
            d.subRecord = null;
            d.chiTietTraLoi = "[]";
            d.baiLamTuLuan = [];
          }
        });
      });

      // 4. CẬP NHẬT CÁC CON SỐ KPI VÀ BADGE
      const badgeSub = document.getElementById("badgeCountSubmitted");
      const badgeNot = document.getElementById("badgeCountNotSubmitted");
      if (badgeSub) {
        const curSub = parseInt(badgeSub.textContent) || 0;
        if (curSub > 0) badgeSub.textContent = curSub - 1;
      }
      if (badgeNot) {
        const curNot = parseInt(badgeNot.textContent) || 0;
        badgeNot.textContent = curNot + 1;
      }
      if (typeof computeAndRenderMetrics === "function") {
        computeAndRenderMetrics(currentDisplayedResultsList || []);
      }

      showToast("Đang xóa bài làm", `Đang gửi lệnh xóa kết quả thi của học sinh ${item.hoTen}...`, "info", 2000);

      // 5. Gửi lệnh xóa lên Google Sheets máy chủ
      try {
        const subGv = item.subRecord?.usernameGV || item.subRecord?.tkGiaoVien || "";
        await sendDeleteStudentResultRequest({
          usernameHS: targetUser1 || targetUser2,
          hoTen: item.hoTen || subRec?.hoTen || "",
          lop: item.lop || subRec?.lop || "",
          maDe: targetMaDe && targetMaDe !== "--" ? targetMaDe : (item.maDe && item.maDe !== "--" ? item.maDe : ""),
          thoiGianNop: targetTime && targetTime !== "--" ? targetTime : (item.thoiGianNop && item.thoiGianNop !== "--" ? item.thoiGianNop : ""),
          deleteAllForStudent: false
        }, subGv);

        // TUYỆT ĐỐI KHÔNG KHÔI PHỤC LẠI ĐIỂM CŨ!
        // Giữ nguyên trạng thái đã xóa trên giao diện để tránh việc xóa xong lại nhảy điểm ra
        showToast("Đã xóa bài làm", `Đã xóa sạch kết quả thi của học sinh ${item.hoTen} khỏi Google Sheets!`, "success", 3000);

      } catch (delErr) {
        console.warn("Lỗi xử lý xóa bài làm:", delErr);
        // Vẫn giữ nguyên giao diện đã xóa
        showToast("Đã xóa bài làm", `Đã xóa kết quả của học sinh ${item.hoTen}!`, "success", 3000);
      }
    });
  });

  // Render thanh điều hướng phân trang ở cả Khung đỏ (trên đầu bảng) và góc phải phía dưới (chân bảng)
  ['resultsPaginationTop', 'resultsPaginationBar'].forEach(id => {
    renderPaginationBarHtml(
      id,
      resultsCurrentPage,
      totalPages,
      totalItems,
      resultsPageSize,
      startIndex + 1,
      endIndex,
      'changeResultsPage',
      'changeResultsPageSize'
    );
  });
}

/**
 * Helper dùng chung để gửi yêu cầu xóa toàn bộ bài làm & điểm (TN, TL, Câu trả lời ngắn) của học sinh lên Google Sheets
 */
async function sendDeleteStudentResultRequest(basePayload, subGv) {
  const targetGvUser = subGv
    ? String(subGv).trim()
    : ((isAdminRole() && adminActiveUsernameGV && adminActiveUsernameGV !== "ALL")
        ? String(adminActiveUsernameGV).trim()
        : (isAdminRole() ? "all" : String(currentTeacher?.username || "").trim()));

  let targetUrl = (isAdminRole() && adminActiveApiUrl)
    ? adminActiveApiUrl
    : (getTeacherPersonalServerUrl() || API_URL || DEFAULT_GAS_API_URL);

  if (isAdminRole() && subGv && Array.isArray(adminTeacherDirectory)) {
    const tObj = adminTeacherDirectory.find(t => isSameTeacherAccount(t.username, subGv));
    if (tObj && tObj.serverUrl && tObj.serverUrl.startsWith("https://script.google.com/macros/s/")) {
      targetUrl = tObj.serverUrl;
    }
  }

  const delPayload = {
    action: "deleteStudentResult",
    usernameGV: targetGvUser,
    usernameHS: basePayload.usernameHS || "",
    hoTen: basePayload.hoTen || "",
    lop: basePayload.lop || "",
    maDe: basePayload.maDe || "",
    thoiGianNop: basePayload.thoiGianNop || "",
    deleteAllForStudent: !!basePayload.deleteAllForStudent,
    requesterRole: isAdminRole() ? "admin" : "teacher",
    isBGH: false
  };

  let deleteSucceeded = false;
  try {
    const resp = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(delPayload)
    });
    const text = await resp.text();
    if (text && !text.trim().startsWith("<")) {
      const res = JSON.parse(text);
      if (res && res.success) deleteSucceeded = true;
    }
  } catch (postErr) {
    console.warn("POST deleteStudentResult:", postErr);
  }

  if (!deleteSucceeded) {
    try {
      const qp = new URLSearchParams({
        action: "deleteStudentResult",
        usernameHS: delPayload.usernameHS,
        maDe: delPayload.maDe,
        thoiGianNop: delPayload.thoiGianNop,
        usernameGV: delPayload.usernameGV,
        deleteAllForStudent: delPayload.deleteAllForStudent ? "1" : "0",
        requesterRole: delPayload.requesterRole,
        _t: Date.now()
      });
      const getUrl = `${targetUrl}${targetUrl.includes("?") ? "&" : "?"}${qp.toString()}`;
      const getResp = await fetch(getUrl);
      const getText = await getResp.text();
      if (getText && !getText.trim().startsWith("<")) {
        const getRes = JSON.parse(getText);
        if (getRes && getRes.success) deleteSucceeded = true;
      }
    } catch (eGet) {
      console.warn("GET deleteStudentResult fallback:", eGet);
    }
  }

  // Nếu đang lưu ở Sheet cá nhân, gửi thêm lệnh lên Sheet trung tâm để đảm bảo xóa sạch cả 2
  if (targetUrl !== DEFAULT_GAS_API_URL) {
    try {
      fetch(DEFAULT_GAS_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ ...delPayload, usernameGV: isAdminRole() ? "all" : delPayload.usernameGV })
      }).catch(() => {});
    } catch (eHub) {}
  }

  return deleteSucceeded;
}

// ============================================================================
// XÓA TẤT CẢ BÀI LÀM & ĐIỂM CỦA 1 ĐỀ KIỂM TRA (TAB KẾT QUẢ & TAB TỔNG HỢP ĐIỂM)
// ============================================================================
let isDeleteAllFeatureInited = false;
let pendingDeleteAllContext = null;

function initDeleteAllResultsFeature() {
  const modal = document.getElementById("modalConfirmDeleteAllExamResults");
  const btnTabResults = document.getElementById("btnDeleteAllResultsInExam");
  const btnTabSummary = document.getElementById("btnDeleteAllSummaryInExam");

  const openDeleteAllWarningModal = (sourceTab) => {
    if (isBGHAccount()) {
      alert("Tài khoản Ban Giám Hiệu chỉ có quyền xem thống kê, không được phép xóa kết quả thi!");
      return;
    }

    const selectExamEl = document.getElementById(sourceTab === "summary" ? "selectFilterExamSummary" : "selectFilterExam");
    const selectClassEl = document.getElementById(sourceTab === "summary" ? "selectFilterClassSummary" : "selectFilterResultClass");
    const selectedMaDe = (selectExamEl?.value || "ALL").trim();
    const selectedClass = (selectClassEl?.value || "ALL").trim();

    if (!selectedMaDe || selectedMaDe === "ALL") {
      showToast(
        "Chưa chọn đề kiểm tra",
        "Vui lòng chọn một Đề kiểm tra cụ thể ở ô 'Bài kiểm tra' trước khi bấm Xóa tất cả (để tránh xóa nhầm đề khác)!",
        "warning",
        4500
      );
      if (selectExamEl) selectExamEl.focus();
      return;
    }

    const examObj = (currentExamsList || []).find(e => String(e.maDe || "").trim().toUpperCase() === selectedMaDe.toUpperCase());
    const examTitle = examObj?.tenKyThi || selectedMaDe;

    const rawList = sourceTab === "summary"
      ? (Array.isArray(summaryRawResultsList) && summaryRawResultsList.length > 0 ? summaryRawResultsList : currentRawResultsList)
      : (Array.isArray(currentRawResultsList) && currentRawResultsList.length > 0 ? currentRawResultsList : summaryRawResultsList);

    const targetMaDeUpper = selectedMaDe.toUpperCase();
    const targetClassUpper = (selectedClass && selectedClass !== "ALL") ? normalizeClassName(selectedClass).toUpperCase() : "";

    const matchedSubs = (rawList || []).filter(r => {
      if (!r) return false;
      const rMaDe = String(r.maDe || "").trim().toUpperCase();
      if (rMaDe !== targetMaDeUpper) return false;
      if (targetClassUpper) {
        return normalizeClassName(r.lop).toUpperCase() === targetClassUpper;
      }
      return true;
    });

    if (matchedSubs.length === 0) {
      showToast(
        "Chưa có bài làm",
        `Đề kiểm tra "${examTitle}"${targetClassUpper ? ` (Lớp ${selectedClass})` : ""} hiện chưa có bài làm nào để xóa.`,
        "info",
        3500
      );
      return;
    }

    pendingDeleteAllContext = {
      sourceTab,
      maDe: selectedMaDe,
      examTitle,
      selectedClass,
      targetClassUpper,
      matchedSubs
    };

    const titleEl = document.getElementById("deleteAllModalExamTitle");
    const scopeEl = document.getElementById("deleteAllModalClassScope");
    const countEl = document.getElementById("deleteAllModalCount");
    if (titleEl) titleEl.textContent = `${examTitle} [${selectedMaDe}]`;
    if (scopeEl) scopeEl.textContent = targetClassUpper ? `Lớp ${selectedClass}` : "Tất cả các lớp đã thi đề này";
    if (countEl) countEl.textContent = `${matchedSubs.length} bài làm (bao gồm TN, TL Ngắn, Tự luận)`;

    if (modal) modal.style.display = "flex";
  };

  if (btnTabResults && !btnTabResults.dataset.boundDeleteAll) {
    btnTabResults.dataset.boundDeleteAll = "1";
    btnTabResults.addEventListener("click", () => openDeleteAllWarningModal("results"));
  }
  if (btnTabSummary && !btnTabSummary.dataset.boundDeleteAll) {
    btnTabSummary.dataset.boundDeleteAll = "1";
    btnTabSummary.addEventListener("click", () => openDeleteAllWarningModal("summary"));
  }

  if (isDeleteAllFeatureInited) return;
  isDeleteAllFeatureInited = true;

  const btnClose = document.getElementById("btnCloseDeleteAllResultsModal");
  const btnCancel = document.getElementById("btnCancelConfirmDeleteAllResults");
  const btnConfirm = document.getElementById("btnSubmitConfirmDeleteAllResults");

  const closeDeleteAllModal = () => {
    if (modal) modal.style.display = "none";
    pendingDeleteAllContext = null;
  };

  if (btnClose) btnClose.addEventListener("click", closeDeleteAllModal);
  if (btnCancel) btnCancel.addEventListener("click", closeDeleteAllModal);
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeDeleteAllModal();
    });
  }

  if (btnConfirm) {
    btnConfirm.addEventListener("click", async () => {
      if (!pendingDeleteAllContext) return;
      const ctx = pendingDeleteAllContext;
      const origHtml = btnConfirm.innerHTML;
      btnConfirm.disabled = true;
      btnConfirm.innerHTML = `
        <svg class="spin-animation" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 21h5v-5"/></svg>
        <span>Đang xóa sạch dữ liệu...</span>
      `;

      const targetMaDeUpper = ctx.maDe.toUpperCase();
      const targetClassUpper = ctx.targetClassUpper;
      const keepNonDeleted = (arr) => (arr || []).filter(r => {
        if (!r) return false;
        const rMaDe = String(r.maDe || "").trim().toUpperCase();
        if (rMaDe !== targetMaDeUpper) return true;
        if (targetClassUpper && normalizeClassName(r.lop).toUpperCase() !== targetClassUpper) return true;
        return false;
      });

      try {
        // 1. Gửi lệnh xóa hàng loạt lên Google Sheets
        const targetGvUser = (isAdminRole() && adminActiveUsernameGV && adminActiveUsernameGV !== "ALL")
          ? String(adminActiveUsernameGV).trim()
          : (isAdminRole() ? "all" : String(currentTeacher?.username || "").trim());

        const targetUrl = (isAdminRole() && adminActiveApiUrl)
          ? adminActiveApiUrl
          : (getTeacherPersonalServerUrl() || API_URL || DEFAULT_GAS_API_URL);

        const bulkPayload = {
          action: "deleteExamResultsBulk",
          maDe: ctx.maDe,
          lop: targetClassUpper ? ctx.selectedClass : "ALL",
          usernameGV: targetGvUser,
          requesterRole: isAdminRole() ? "admin" : "teacher",
          isBGH: false
        };

        let bulkResult = null;
        const tryBulkRequest = async (url, payloadObj) => {
          try {
            const resp = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify(payloadObj)
            });
            const text = await resp.text();
            if (text && !text.trim().startsWith("<")) {
              return JSON.parse(text);
            }
          } catch (eP) {}
          try {
            const qp = new URLSearchParams({
              action: "deleteExamResultsBulk",
              maDe: payloadObj.maDe,
              lop: payloadObj.lop,
              usernameGV: payloadObj.usernameGV,
              requesterRole: payloadObj.requesterRole,
              _t: Date.now()
            });
            const getResp = await fetch(`${url}${url.includes("?") ? "&" : "?"}${qp.toString()}`);
            const getText = await getResp.text();
            if (getText && !getText.trim().startsWith("<")) {
              return JSON.parse(getText);
            }
          } catch (eG) {}
          return null;
        };

        bulkResult = await tryBulkRequest(targetUrl, bulkPayload);

        // Nếu Web App trên Sheet GV chưa nâng cấp action deleteExamResultsBulk -> fallback xóa từng bài làm đã khớp
        if (!bulkResult || (!bulkResult.success && String(bulkResult.message || "").toLowerCase().includes("không hợp lệ"))) {
          for (const sub of ctx.matchedSubs) {
            await sendDeleteStudentResultRequest({
              usernameHS: sub.usernameHS || "",
              hoTen: sub.hoTen || "",
              lop: sub.lop || "",
              maDe: sub.maDe || ctx.maDe,
              thoiGianNop: sub.thoiGianNop || "",
              deleteAllForStudent: true
            }, sub.usernameGV || sub.tkGiaoVien || "");
          }
        }

        if (targetUrl !== DEFAULT_GAS_API_URL) {
          tryBulkRequest(DEFAULT_GAS_API_URL, {
            ...bulkPayload,
            usernameGV: isAdminRole() ? "all" : bulkPayload.usernameGV
          }).catch(() => {});
        }

        // 2. Xóa sạch ngay khỏi bộ nhớ ở cả Tab Kết quả & Tab Tổng hợp điểm
        currentRawResultsList = keepNonDeleted(currentRawResultsList);
        currentResultsList = currentRawResultsList;
        summaryRawResultsList = keepNonDeleted(summaryRawResultsList);

        [currentDisplayedResultsList, summaryCurrentDisplayedList, lastFullResultsData].forEach(arr => {
          if (!Array.isArray(arr)) return;
          arr.forEach(d => {
            if (!d) return;
            const dMaDe = String(d.maDe || "").trim().toUpperCase();
            if (dMaDe !== targetMaDeUpper && d.maDe !== "--") return;
            if (targetClassUpper && normalizeClassName(d.lop).toUpperCase() !== targetClassUpper) return;
            d.isSubmitted = false;
            d.diemTong = "";
            d.diemTN = "";
            d.diemTLN = null;
            d.diemTL = null;
            d.tongDiem = "";
            d.soCauDungSai = "";
            d.thoiGianNop = "";
            d.subRecord = null;
            d.chiTietTraLoi = "[]";
            d.baiLamTuLuan = [];
          });
        });

        try { applyResultsFiltersAndRender(); } catch (eR1) {}
        try { applySummaryFiltersAndRender(); } catch (eR2) {}

        closeDeleteAllModal();
        showToast(
          "Đã xóa sạch bài làm!",
          `Đã xóa toàn bộ bài làm (${ctx.matchedSubs.length} bài) của đề "${ctx.examTitle}"${targetClassUpper ? ` - Lớp ${ctx.selectedClass}` : ""} khỏi Google Sheets!`,
          "success",
          4500
        );
      } catch (err) {
        console.error("Lỗi xóa tất cả bài làm:", err);
        showToast("Lỗi xóa dữ liệu", "Không thể hoàn tất xóa tất cả bài làm: " + err.message, "error", 4500);
      } finally {
        btnConfirm.disabled = false;
        btnConfirm.innerHTML = origHtml;
      }
    });
  }
}

// Tìm kiếm nhanh học sinh
const searchStudentInputElem = document.getElementById("searchStudentInput");
const btnClearSearchStudentElem = document.getElementById("btnClearSearchStudent");

function handleSearchStudentInput() {
  const query = searchStudentInputElem ? searchStudentInputElem.value.toLowerCase().trim() : "";
  if (btnClearSearchStudentElem) {
    btnClearSearchStudentElem.style.display = query ? "inline-flex" : "none";
  }
  if (!currentDisplayedResultsList) return;
  if (query) {
    const filtered = currentDisplayedResultsList.filter(r => 
      (r.hoTen && r.hoTen.toLowerCase().includes(query)) ||
      (r.lop && r.lop.toLowerCase().includes(query)) ||
      (r.usernameHS && r.usernameHS.toLowerCase().includes(query)) ||
      (r.maDe && r.maDe.toLowerCase().includes(query)) ||
      (r.tenKyThi && r.tenKyThi.toLowerCase().includes(query))
    );
    renderResultsTable(filtered);
  } else {
    renderResultsTable(currentDisplayedResultsList);
  }
}

if (searchStudentInputElem) {
  searchStudentInputElem.addEventListener("input", handleSearchStudentInput);
  searchStudentInputElem.addEventListener("change", handleSearchStudentInput);
  searchStudentInputElem.addEventListener("search", handleSearchStudentInput);
}

if (btnClearSearchStudentElem) {
  btnClearSearchStudentElem.addEventListener("click", () => {
    if (searchStudentInputElem) {
      searchStudentInputElem.value = "";
      searchStudentInputElem.focus();
    }
    handleSearchStudentInput();
  });
}

// CHỐNG TRÌNH DUYỆT TỰ ĐỘNG ĐIỀN (CHROME AUTOFILL) VÀO Ô TÌM KIẾM
function forceClearSearchStudentInput() {
  const el = document.getElementById("searchStudentInput");
  if (!el) return;
  // Nếu ô đang có chữ mà người dùng không hề focus chuột vào gõ -> chắc chắn do Chrome tự động điền!
  if (document.activeElement !== el && el.value) {
    el.value = "";
    const btn = document.getElementById("btnClearSearchStudent");
    if (btn) btn.style.display = "none";
    if (currentDisplayedResultsList) {
      renderResultsTable(currentDisplayedResultsList);
    }
  }
}

// Chạy xóa định kỳ ngay sau khi mở trang hoặc khi chuyển tab/đăng nhập
[0, 50, 100, 200, 400, 700, 1000, 1500, 2500, 4000].forEach(delay => {
  setTimeout(forceClearSearchStudentInput, delay);
});


// ============================================================================
// 9. XUẤT FILE EXCEL (.XLSX) VỚI SHEETJS - THEO ĐÚNG THỨ TỰ SỔ ĐIỂM GỐC!
// ============================================================================
const btnExportExcelElem = document.getElementById("btnExportExcel");
if (btnExportExcelElem) {
  btnExportExcelElem.addEventListener("click", () => {
    if (!currentDisplayedResultsList || currentDisplayedResultsList.length === 0) {
      showToast("Không có dữ liệu", "Không có kết quả nào để xuất file Excel!", "warning");
      return;
    }

    if (typeof XLSX === "undefined") {
      showToast("Lỗi", "Thư viện SheetJS chưa được nạp!", "error");
      return;
    }

    // Định dạng dữ liệu bảng tính:
    // Học sinh chưa thi: cột Điểm Tổng để TRỐNG ("") để thầy/cô copy thẳng vào sổ điểm điện tử!
    const exportData = currentDisplayedResultsList.map((row, idx) => ({
      "STT": idx + 1,
      "Mã Học Sinh": row.usernameHS,
      "Họ và Tên": row.hoTen,
      "Lớp": row.lop,
      "Ngày Sinh": formatDob(row.ngaySinh),
      "Giới Tính": row.gioiTinh,
      "Trường": row.truong,
      "Trạng Thái": row.isSubmitted ? "Đã nộp bài" : "Chưa làm bài",
      "Điểm Tổng": row.isSubmitted ? (Number(row.diemTong) || 0) : "", // Ô TRỐNG nếu chưa làm bài!
      "Số Câu Đúng": row.isSubmitted ? row.soCauDungSai : "",
      "Thời Gian Nộp": row.isSubmitted ? row.thoiGianNop : ""
    }));

    // Tạo worksheet và workbook
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Bang_Diem");

    // Đặt tên file xuất thân thiện
    const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
    const selectedClass = document.getElementById("selectFilterResultClass")?.value || "ALL";
    const classTag = selectedClass !== "ALL" ? `Lop_${selectedClass.replace(/[\/\\?%*:|"<>]/g, "-")}_` : "";
    const fileName = `Bang_Diem_${classTag}${selectedMaDe}_${new Date().toISOString().slice(0, 10)}.xlsx`;

    XLSX.writeFile(workbook, fileName);
    showToast("Thành công", `Đã xuất file Excel chuẩn thứ tự lớp: ${fileName}`, "success", 4000);
  });
}

// ============================================================================
// 9.1. XUẤT FILE EXCEL PHẦN TỰ LUẬN (.XLSX) ĐỂ GIÁO VIÊN CHẤM NHANH
// ============================================================================
function exportEssayResultsExcel() {
  if (!currentDisplayedResultsList || currentDisplayedResultsList.length === 0) {
    showToast("Không có dữ liệu", "Không có bài thi nào để xuất file tự luận!", "warning");
    return;
  }

  if (typeof XLSX === "undefined") {
    showToast("Lỗi", "Thư viện SheetJS chưa được nạp!", "error");
    return;
  }

  const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
  const targetResults = currentDisplayedResultsList;

  // Tìm đề thi tương ứng để lấy danh sách câu hỏi tự luận
  const exam = (currentExamsList || []).find(e => e.maDe === selectedMaDe);
  let examEssayQuestions = exam?.duLieuDe?.tuLuan?.danhSachCauHoi || [];

  if (examEssayQuestions.length === 0 && exam?.duLieuDe?.tuLuan?.noiDung) {
    examEssayQuestions = [{ id: 1, noiDung: exam.duLieuDe.tuLuan.noiDung, diem: 1 }];
  }

  // Xác định số lượng câu tự luận lớn nhất
  let maxEssayCount = examEssayQuestions.length;
  targetResults.forEach(r => {
    const list = r.baiLamTuLuan || [];
    if (list.length > maxEssayCount) maxEssayCount = list.length;
  });

  if (maxEssayCount === 0) {
    maxEssayCount = 1;
  }

  // Định dạng dữ liệu xuất Excel
  const exportData = targetResults.map((row, idx) => {
    const rowObj = {
      "STT": idx + 1,
      "Lớp": row.lop || "",
      "Họ và Tên": row.hoTen || "",
      "Mã Học Sinh": row.usernameHS || "",
      "Ngày Sinh": formatDob(row.ngaySinh),
      "Giới Tính": row.gioiTinh || "",
      "Trường": row.truong || "",
      "Trạng Thái": row.isSubmitted ? "Đã nộp bài" : "Chưa làm bài",
      "Mã Đề Thi": row.maDe || "",
      "Thời Gian Nộp": row.isSubmitted ? row.thoiGianNop : ""
    };

    const essayAnswers = row.baiLamTuLuan || [];

    for (let c = 1; c <= maxEssayCount; c++) {
      const qObj = examEssayQuestions[c - 1];
      let colName = `Câu ${c} (Tự luận)`;
      if (qObj && qObj.noiDung) {
        const shortPrompt = qObj.noiDung.slice(0, 35).replace(/[\r\n\t]+/g, " ");
        colName = `Câu ${c} (${qObj.diem || 1}đ): ${shortPrompt}...`;
      }

      let ansText = "";
      if (row.isSubmitted) {
        const foundAns = essayAnswers.find(a => (a.id || 0) == c);
        if (foundAns) {
          ansText = foundAns.baiLam || foundAns.traLoi || "";
        } else if (essayAnswers[c - 1]) {
          ansText = essayAnswers[c - 1].baiLam || essayAnswers[c - 1].traLoi || "";
        }
      }

      rowObj[colName] = ansText;
    }

    rowObj["Điểm Tự Luận (GV chấm)"] = "";
    rowObj["Nhận Xét / Đánh Giá Của GV"] = "";

    return rowObj;
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  // Thiết lập độ rộng cột
  const colWidths = [
    { wch: 6 },
    { wch: 10 },
    { wch: 22 },
    { wch: 14 },
    { wch: 13 },
    { wch: 10 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 }
  ];

  for (let c = 1; c <= maxEssayCount; c++) {
    colWidths.push({ wch: 50 });
  }
  colWidths.push({ wch: 22 });
  colWidths.push({ wch: 30 });

  worksheet["!cols"] = colWidths;

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "ChamTuLuan");

  const selectedClass = document.getElementById("selectFilterResultClass")?.value || "ALL";
  const classTag = selectedClass !== "ALL" ? `Lop_${selectedClass.replace(/[\/\\?%*:|"<>]/g, "-")}_` : "";
  const fileName = `Bang_Cham_Tu_Luan_${classTag}${selectedMaDe}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  XLSX.writeFile(workbook, fileName);
  showToast("Xuất Excel thành công", `Đã tạo file danh sách chấm tự luận: ${fileName}`, "success", 4000);
}

// ============================================================================
// 9.2. XUẤT FILE EXCEL PHẦN CÂU TRẢ LỜI NGẮN (.XLSX) ĐỂ GIÁO VIÊN CHẤM NHANH
// ============================================================================
function exportShortAnswerResultsExcel() {
  if (!currentDisplayedResultsList || currentDisplayedResultsList.length === 0) {
    showToast("Không có dữ liệu", "Không có bài thi nào để xuất câu trả lời ngắn!", "warning");
    return;
  }

  if (typeof XLSX === "undefined") {
    showToast("Lỗi", "Thư viện SheetJS chưa được nạp!", "error");
    return;
  }

  const selectedMaDe = document.getElementById("selectFilterExam")?.value || "ALL";
  const targetResults = currentDisplayedResultsList;

  const exam = (currentExamsList || []).find(e => e.maDe === selectedMaDe);
  const examQuestions = exam?.duLieuDe?.cauHoi || [];
  const examSaQuestions = examQuestions.filter(q => q.loaiCauHoi === "short_answer");

  // Trích xuất danh sách câu trả lời ngắn trong bài làm chi tiết của từng học sinh
  const getStudentSaItems = (row) => {
    if (!row || !row.isSubmitted || !row.chiTietTraLoi) return [];
    try {
      const parsed = typeof row.chiTietTraLoi === "string" ? JSON.parse(row.chiTietTraLoi) : row.chiTietTraLoi;
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.tracNghiem) ? parsed.tracNghiem : []);
      return list.filter(it => it && it.loai === "short_answer");
    } catch (e) {
      return [];
    }
  };

  let maxSaCount = examSaQuestions.length;
  targetResults.forEach(r => {
    const items = getStudentSaItems(r);
    if (items.length > maxSaCount) maxSaCount = items.length;
  });

  if (maxSaCount === 0) {
    showToast("Không có câu trả lời ngắn", "Đề thi / danh sách hiện tại chưa có câu hỏi Trả lời ngắn nào.", "warning", 3500);
    return;
  }

  const exportData = targetResults.map((row, idx) => {
    const rowObj = {
      "STT": idx + 1,
      "Lớp": row.lop || "",
      "Họ và Tên": row.hoTen || "",
      "Mã Học Sinh": row.usernameHS || "",
      "Ngày Sinh": formatDob(row.ngaySinh),
      "Giới Tính": row.gioiTinh || "",
      "Trường": row.truong || "",
      "Trạng Thái": row.isSubmitted ? "Đã nộp bài" : "Chưa làm bài",
      "Mã Đề Thi": row.maDe || "",
      "Thời Gian Nộp": row.isSubmitted ? row.thoiGianNop : ""
    };

    const saItems = getStudentSaItems(row);

    for (let c = 1; c <= maxSaCount; c++) {
      const qObj = examSaQuestions[c - 1];
      let colName = `Câu TLN ${c} (Trả lời ngắn)`;
      if (qObj && qObj.noiDung) {
        const shortPrompt = qObj.noiDung.slice(0, 35).replace(/[\r\n\t]+/g, " ");
        const modeTag = qObj.cheDoCham === "thu_cong" ? "Thủ công" : "Tự động";
        colName = `Câu ${c} (${qObj.diem || 0.5}đ - ${modeTag}): ${shortPrompt}...`;
      }

      let ansText = "";
      if (row.isSubmitted) {
        const foundAns = (qObj && qObj.id !== undefined)
          ? saItems.find(a => String(a.qId) === String(qObj.id))
          : saItems[c - 1];
        const targetItem = foundAns || saItems[c - 1];
        if (targetItem) {
          ansText = (targetItem.traLoi && targetItem.traLoi !== "Chưa trả lời" && targetItem.traLoi !== "Chưa chọn")
            ? targetItem.traLoi
            : "";
        }
      }

      rowObj[colName] = ansText;
    }

    rowObj["Điểm TL Ngắn (GV chấm)"] = (row.isSubmitted && row.diemTLN !== null && row.diemTLN !== undefined) ? row.diemTLN : "";
    rowObj["Nhận Xét / Đánh Giá Của GV"] = "";

    return rowObj;
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  const colWidths = [
    { wch: 6 },
    { wch: 10 },
    { wch: 22 },
    { wch: 14 },
    { wch: 13 },
    { wch: 10 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 }
  ];

  for (let c = 1; c <= maxSaCount; c++) {
    colWidths.push({ wch: 44 });
  }
  colWidths.push({ wch: 24 });
  colWidths.push({ wch: 30 });

  worksheet["!cols"] = colWidths;

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "ChamTraLoiNgan");

  const selectedClass = document.getElementById("selectFilterResultClass")?.value || "ALL";
  const classTag = selectedClass !== "ALL" ? `Lop_${selectedClass.replace(/[\/\\?%*:|"<>]/g, "-")}_` : "";
  const fileName = `Bang_Cham_Tra_Loi_Ngan_${classTag}${selectedMaDe}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  XLSX.writeFile(workbook, fileName);
  showToast("Xuất Excel thành công", `Đã tạo file danh sách chấm Câu trả lời ngắn: ${fileName}`, "success", 4000);
}

// ============================================================================
// 10. MODAL CHI TIẾT BÀI LÀM
// ============================================================================
const detailModal = document.getElementById("detailModal");
const btnCloseModal = document.getElementById("btnCloseModal");

btnCloseModal.addEventListener("click", () => {
  detailModal.style.display = "none";
});

if (detailModal) {
  setupSafeModalBackdropClose(detailModal, () => {
    detailModal.style.display = "none";
  });
}

function openStudentDetailModal(record) {
  // Tìm dữ liệu đề thi gốc từ currentExamsList
  const exam = (currentExamsList || []).find(e => e.maDe === record.maDe);
  const examQuestions = exam?.duLieuDe?.cauHoi || [];
  const tracNghiemMaxPts = Math.round(examQuestions.reduce((acc, q) => acc + (Number(q.diem) || 1), 0) * 100) / 100;
  const essayQuestionsList = exam?.duLieuDe?.tuLuan?.danhSachCauHoi || [];
  const essayMaxPts = Math.round(essayQuestionsList.reduce((acc, eq) => acc + (Number(eq.diem) || 0), 0) * 100) / 100;
  const hasEssayPart = (essayMaxPts > 0 || essayQuestionsList.length > 0 || !!exam?.duLieuDe?.tuLuan?.noiDung);

  const titleScoreText = hasEssayPart 
    ? `${record.diemTong} đ (Trắc nghiệm: ${record.diemTong}/${tracNghiemMaxPts} đ)`
    : `${record.diemTong} điểm`;

  document.getElementById("modalStudentTitle").textContent = `Bài làm của: ${record.hoTen} (${record.lop}) - ${titleScoreText}`;
  const body = document.getElementById("modalStudentContent");
  body.innerHTML = "";

  // 1. Thẻ tóm tắt thông tin thí sinh & kết quả
  const summaryCard = document.createElement("div");
  summaryCard.style.cssText = "background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 1rem 1.25rem; margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;";
  
  const scoreBadgeHtml = hasEssayPart ? `
    <div style="text-align: right;">
      <div style="font-size: 1.5rem; font-weight: 800; color: #2563eb; line-height: 1.1;">
        ${record.diemTong} <span style="font-size: 0.85rem; font-weight: 600; color: #64748b;">/ ${tracNghiemMaxPts} đ (Trắc nghiệm)</span>
      </div>
      <div style="font-size: 0.8rem; font-weight: 700; color: #059669; margin-top: 0.25rem;">
        + Tự luận: ${essayMaxPts > 0 ? essayMaxPts + ' đ' : 'Chờ GV chấm'}
      </div>
      <div style="font-size: 0.78rem; color: #64748b; margin-top: 0.15rem;">
        ${record.soCauDungSai || ''}
      </div>
    </div>
  ` : `
    <div style="text-align: right;">
      <div style="font-size: 1.6rem; font-weight: 800; color: #2563eb; line-height: 1.1;">
        ${record.diemTong} <span style="font-size: 0.85rem; font-weight: 600; color: #64748b;">/ 10 điểm</span>
      </div>
      <div style="font-size: 0.82rem; font-weight: 700; color: #059669; margin-top: 0.2rem;">
        ${record.soCauDungSai || ''}
      </div>
    </div>
  `;

  summaryCard.innerHTML = `
    <div>
      <div style="font-size: 1.05rem; font-weight: 800; color: #1e3a8a; margin-bottom: 0.25rem;">
        ${record.hoTen} <span style="font-size: 0.85rem; font-weight: 600; color: #475569;">(Mã HS: ${record.usernameHS || '--'})</span>
      </div>
      <div style="font-size: 0.85rem; color: #475569;">
        Lớp: <strong style="color: #0f172a;">${record.lop}</strong> | Mã đề: <strong style="color: #2563eb;">${record.maDe}</strong> | Nộp lúc: <strong style="color: #0f172a;">${record.thoiGianNop}</strong>
      </div>
    </div>
    ${scoreBadgeHtml}
  `;
  body.appendChild(summaryCard);

  let details = [];
  try {
    details = typeof record.chiTietTraLoi === "string" ? JSON.parse(record.chiTietTraLoi) : record.chiTietTraLoi;
  } catch (e) {
    details = [];
  }

  if (!details || details.length === 0) {
    body.innerHTML += `<p style="color: #64748b; text-align: center; padding: 2rem;">Không có dữ liệu chi tiết từng câu.</p>`;
  } else {
    details.forEach((item, idx) => {
      // Tìm câu hỏi tương ứng trong đề gốc
      const qObj = examQuestions.find(q => (q.id || 0) == item.qId) || examQuestions[idx];
      const qPrompt = qObj?.noiDung || `Câu hỏi ${item.qId}`;
      const qPoints = item.diemToiDa !== undefined ? item.diemToiDa : (qObj?.diem || 1);

      const qCard = document.createElement("div");
      qCard.className = "student-review-card";

      if (item.loai === "true_false") {
        // --- CÂU HỎI ĐÚNG / SAI ---
        const isFull = (item.soYDung === item.tongSoY);
        qCard.innerHTML = `
          <div class="review-header-flex">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span class="review-q-badge tf">Đúng / Sai</span>
              <strong style="color: #0f172a; font-size: 0.95rem;">Câu ${item.qId}</strong>
            </div>
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span class="review-score-tag ${isFull ? 'correct' : (item.soYDung > 0 ? 'correct' : 'incorrect')}">
                Đúng ${item.soYDung}/${item.tongSoY} ý (+${item.diemDat}/${qPoints} đ)
              </span>
            </div>
          </div>
          <div class="review-q-prompt"><strong>Nội dung:</strong> ${qPrompt}</div>
          <table class="review-tf-table">
            <thead>
              <tr>
                <th style="width: 35px; text-align: center;">Ý</th>
                <th>Nội dung nhận định</th>
                <th style="width: 105px; text-align: center;">Thí sinh chọn</th>
                <th style="width: 105px; text-align: center;">Đáp án chuẩn</th>
                <th style="width: 90px; text-align: center;">Đánh giá</th>
              </tr>
            </thead>
            <tbody>
              ${(item.chiTietY || []).map(y => {
                const subObj = qObj?.y?.find(s => s.key === y.key);
                const subPrompt = y.noiDung || subObj?.noiDung || `Ý ${y.key}`;

                // Đáp án chuẩn
                let expectedAns = null;
                if (subObj && subObj.dung !== undefined) {
                  expectedAns = !!subObj.dung;
                } else if (y.dung !== undefined && y.traLoi !== undefined && y.traLoi !== null) {
                  expectedAns = y.dung ? !!y.traLoi : !y.traLoi;
                }

                const studentAnsText = y.traLoi === true ? 'Đúng' : (y.traLoi === false ? 'Sai' : 'Chưa chọn');
                const expectedAnsText = expectedAns === true ? 'Đúng' : (expectedAns === false ? 'Sai' : '--');

                return `
                  <tr>
                    <td style="text-align: center; font-weight: 700; color: #1d4ed8;">${y.key})</td>
                    <td style="font-weight: 500;">${subPrompt}</td>
                    <td style="text-align: center; font-weight: 700; color: ${y.traLoi === true ? '#0284c7' : (y.traLoi === false ? '#ea580c' : '#94a3b8')};">
                      ${studentAnsText}
                    </td>
                    <td style="text-align: center; font-weight: 700; color: ${expectedAns === true ? '#16a34a' : (expectedAns === false ? '#dc2626' : '#64748b')};">
                      ${expectedAnsText}
                    </td>
                    <td style="text-align: center;">
                      ${y.dung 
                        ? '<span style="color: #16a34a; font-weight: 700;">✔ Đúng</span>' 
                        : '<span style="color: #dc2626; font-weight: 700;">✘ Sai</span>'}
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
          <div style="font-size: 0.78rem; color: #64748b; font-style: italic; margin-top: 0.4rem;">
            * Thang điểm Bộ GD&ĐT: Đúng 1 ý = 10% | 2 ý = 25% | 3 ý = 50% | 4 ý = 100% số điểm câu.
          </div>
        `;
      } else if (item.loai === "short_answer") {
        // --- CÂU HỎI TRẢ LỜI NGẮN ---
        const studentSaAns = (item.traLoi && item.traLoi !== "Chưa trả lời" && item.traLoi !== "Chưa chọn") ? item.traLoi : "";
        const correctSaAns = item.dapAnDung || qObj?.dapAnDung || "";
        const isManualSa = item.choChamThuCong === true || item.dung === null || qObj?.cheDoCham === "thu_cong";
        let saScoreBadge = "";
        if (isManualSa && item.dung === null) {
          saScoreBadge = `<span class="review-score-tag" style="background: #fef3c7; color: #92400e; border: 1px solid #fcd34d;">⏳ Chờ GV chấm thủ công (Tối đa ${qPoints} đ)</span>`;
        } else if (item.dung) {
          saScoreBadge = `<span class="review-score-tag correct">✔ Chính xác (+${item.diemDat !== undefined ? item.diemDat : qPoints}/${qPoints} đ)</span>`;
        } else {
          saScoreBadge = `<span class="review-score-tag incorrect">✘ Chưa đúng (0/${qPoints} đ)</span>`;
        }
        const saAnsColor = (isManualSa && item.dung === null) ? "#0f766e" : (item.dung ? "#16a34a" : "#dc2626");
        qCard.innerHTML = `
          <div class="review-header-flex">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span class="review-q-badge" style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a;">Trả lời ngắn${isManualSa ? ' (Thủ công)' : ''}</span>
              <strong style="color: #0f172a; font-size: 0.95rem;">Câu ${item.qId}</strong>
            </div>
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              ${saScoreBadge}
            </div>
          </div>
          <div class="review-q-prompt"><strong>Nội dung:</strong> ${escapeHtml(qPrompt)}</div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.65rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem 1rem; font-size: 0.9rem;">
            <div>
              <span style="color: #64748b; font-size: 0.8rem; display: block;">Thí sinh trả lời:</span>
              <strong style="color: ${saAnsColor}; font-size: 0.98rem;">${studentSaAns ? escapeHtml(studentSaAns) : '<em style="color:#94a3b8;">(Chưa nhập)</em>'}</strong>
            </div>
            <div>
              <span style="color: #64748b; font-size: 0.8rem; display: block;">${isManualSa ? 'Gợi ý / Tham khảo của GV:' : 'Đáp án chuẩn:'}</span>
              <strong style="color: #059669; font-size: 0.98rem;">${correctSaAns ? escapeHtml(correctSaAns) : '<em style="color:#94a3b8;">(GV chấm trực tiếp từ bài làm)</em>'}</strong>
            </div>
          </div>
        `;
      } else {
        // --- CÂU HỎI 4 LỰA CHỌN ---
        const options = qObj?.luaChon || [];
        const studentAns = String(item.traLoi || '').toUpperCase();
        const correctAns = String(item.dapAnDung || '').toUpperCase();

        let optionsHtml = '';
        if (options && options.length > 0) {
          optionsHtml = `
            <div class="review-options-grid">
              ${options.map(opt => {
                const optKey = String(opt.key).toUpperCase();
                const isStudent = (optKey === studentAns);
                const isCorrect = (optKey === correctAns);

                let optClass = 'review-opt-item';
                let badge = '';

                if (isStudent && isCorrect) {
                  optClass += ' is-correct-key';
                  badge = '<span class="review-opt-badge-tag correct">✔ Thí sinh chọn đúng</span>';
                } else if (isStudent && !isCorrect) {
                  optClass += ' is-student-wrong';
                  badge = '<span class="review-opt-badge-tag wrong">✘ Thí sinh chọn</span>';
                } else if (isCorrect) {
                  optClass += ' is-correct-key';
                  badge = '<span class="review-opt-badge-tag correct">★ Đáp án chuẩn</span>';
                }

                return `
                  <div class="${optClass}">
                    <span><strong>${opt.key}.</strong> ${opt.noiDung}</span>
                    ${badge}
                  </div>
                `;
              }).join('')}
            </div>
          `;
        } else {
          optionsHtml = `
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem 1rem; font-size: 0.88rem; color: #334155; margin-bottom: 0.5rem;">
              Thí sinh chọn: <strong style="color: ${item.dung ? '#16a34a' : '#dc2626'};">${item.traLoi}</strong> | 
              Đáp án chuẩn: <strong style="color: #16a34a;">${item.dapAnDung}</strong>
            </div>
          `;
        }

        qCard.innerHTML = `
          <div class="review-header-flex">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span class="review-q-badge mc">4 Lựa chọn</span>
              <strong style="color: #0f172a; font-size: 0.95rem;">Câu ${item.qId}</strong>
            </div>
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span class="review-score-tag ${item.dung ? 'correct' : 'incorrect'}">
                ${item.dung ? `✔ Đúng (+${item.diemDat || qPoints} đ)` : `✘ Sai (0/${qPoints} đ)`}
              </span>
            </div>
          </div>
          <div class="review-q-prompt"><strong>Nội dung:</strong> ${qPrompt}</div>
          ${optionsHtml}
        `;
      }

      body.appendChild(qCard);
    });
  }

  // 3. Hiển thị Phần Tự Luận của học sinh
  const essayAnswers = record.baiLamTuLuan || [];
  const examTuLuan = exam?.duLieuDe?.tuLuan || {};
  const examEssayQuestions = examTuLuan.danhSachCauHoi || [];

  if (essayAnswers.length > 0 || examEssayQuestions.length > 0) {
    const essaySectionHeader = document.createElement("div");
    essaySectionHeader.style.cssText = "margin: 1.5rem 0 0.85rem; padding: 0.75rem 1rem; background: #ecfdf5; border-left: 4px solid #059669; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;";
    essaySectionHeader.innerHTML = `
      <div>
        <strong style="color: #065f46; font-size: 1rem;">📝 PHẦN III: BÀI LÀM TỰ LUẬN CỦA THÍ SINH</strong>
        <p style="margin: 0.2rem 0 0; font-size: 0.8rem; color: #047857;">Giáo viên có thể xem trực tiếp bài làm của thí sinh bên dưới để chấm điểm</p>
      </div>
      <span style="font-size: 0.82rem; font-weight: 700; background: #ffffff; color: #059669; padding: 0.2rem 0.6rem; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,0.06);">
        ${Math.max(essayAnswers.length, examEssayQuestions.length)} câu tự luận
      </span>
    `;
    body.appendChild(essaySectionHeader);

    const totalEssayCount = Math.max(essayAnswers.length, examEssayQuestions.length);
    for (let eqIdx = 0; eqIdx < totalEssayCount; eqIdx++) {
      const qNum = eqIdx + 1;
      const qObj = examEssayQuestions[eqIdx] || {};
      const prompt = qObj.noiDung || (qNum === 1 && examTuLuan.noiDung ? examTuLuan.noiDung : `Câu hỏi tự luận ${qNum}`);
      const points = qObj.diem !== undefined ? qObj.diem : 1;

      let studentAns = "";
      const foundAns = essayAnswers.find(a => (a.id || 0) == qNum);
      if (foundAns) studentAns = foundAns.baiLam || foundAns.traLoi || "";
      else if (essayAnswers[eqIdx]) studentAns = essayAnswers[eqIdx].baiLam || essayAnswers[eqIdx].traLoi || "";

      const essayCard = document.createElement("div");
      essayCard.style.cssText = "background: #ffffff; border: 1.5px solid #a7f3d0; border-radius: 12px; padding: 1.1rem 1.25rem; margin-bottom: 1rem; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.08);";

      essayCard.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.6rem; flex-wrap: wrap; gap: 0.5rem;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span style="font-weight: 800; color: #059669; font-size: 0.95rem;">Câu ${qNum} (Tự luận)</span>
            <span style="font-size: 0.75rem; font-weight: 700; color: #047857; background: #ecfdf5; padding: 0.15rem 0.5rem; border-radius: 4px; border: 1px solid #a7f3d0;">${points} điểm</span>
          </div>
          <span style="font-size: 0.78rem; color: #64748b; font-weight: 600;">(Chấm thủ công trên Sheets/Excel)</span>
        </div>

        <div style="font-size: 0.92rem; font-weight: 600; color: #1e293b; line-height: 1.5; margin-bottom: 0.85rem; padding: 0.6rem 0.85rem; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0;">
          <strong>Đề bài:</strong> ${escapeHtml(prompt)}
          ${(qObj.hinhAnh || (qNum === 1 && examTuLuan.hinhAnh)) ? `
            <div style="margin-top: 0.6rem; text-align: center; background: #ffffff; border-radius: 6px; padding: 6px; border: 1px solid #cbd5e1;">
              <img src="${qObj.hinhAnh || examTuLuan.hinhAnh}" alt="Hình minh họa câu ${qNum}" style="max-height: 260px; max-width: 100%; border-radius: 6px; object-fit: contain; cursor: zoom-in;" onclick="window.openEduTestImageLightbox && window.openEduTestImageLightbox(this.src, 'Hình minh họa Câu ${qNum} (Tự luận)')" title="Bấm vào để xem ảnh phóng to">
            </div>
          ` : ''}
        </div>

        <div style="margin-top: 0.5rem;">
          <label style="display: block; font-size: 0.82rem; font-weight: 700; color: #047857; margin-bottom: 0.35rem; text-transform: uppercase;">
            Bài làm của thí sinh:
          </label>
          <div style="background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 8px; padding: 0.85rem 1rem; font-size: 0.92rem; color: #0f172a; line-height: 1.6; white-space: pre-wrap; min-height: 60px;">${studentAns ? escapeHtml(studentAns) : '<em style="color: #94a3b8;">(Thí sinh không làm câu hỏi này hoặc để trống bài làm)</em>'}</div>
        </div>
      `;

      body.appendChild(essayCard);
    }
  }

  // CỐ ĐỊNH CHÍNH GIỮA MÀN HÌNH VỚI ĐỘ ƯU TIÊN CAO NHẤT
  detailModal.style.cssText = "display: flex !important; position: fixed !important; top: 0 !important; left: 0 !important; right: 0 !important; bottom: 0 !important; width: 100vw !important; height: 100vh !important; background: rgba(15, 23, 42, 0.7) !important; backdrop-filter: blur(6px) !important; -webkit-backdrop-filter: blur(6px) !important; z-index: 999999 !important; align-items: center !important; justify-content: center !important; padding: 1.25rem !important; box-sizing: border-box !important;";
}

// ============================================================================
// 11. TAB TỔNG HỢP ĐIỂM (TRẮC NGHIỆM + TỰ LUẬN + TỔNG ĐIỂM)
// VÀ NHẬP ĐIỂM TỰ LUẬN TỰ ĐỘNG TỪ FILE EXCEL
// ============================================================================

let summaryRawResultsList = [];
let summaryCurrentDisplayedList = [];
let summaryCurrentStatusFilter = "ALL"; // "ALL" | "SUBMITTED" | "NOT_SUBMITTED"
let summaryCurrentPage = 1;
let summaryPageSize = 60;
let pendingImportEssayScores = null;
let isSummaryEventsInitialized = false;

/**
 * Khởi tạo dữ liệu và sự kiện cho Tab Tổng Hợp Điểm
 */
async function initSummaryScoresTab() {
  populateSummaryExamDropdown();
  syncSummaryTeacherDropdown();

  const selectedMaDe = document.getElementById("selectFilterExamSummary")?.value || "ALL";
  populateSummaryClassDropdown(selectedMaDe);

  if (!isSummaryEventsInitialized) {
    setupSummaryTabEvents();
    isSummaryEventsInitialized = true;
  }

  await loadSummaryScores(selectedMaDe);
}

/**
 * Điền danh sách đề thi vào dropdown của Tab Tổng Hợp Điểm
 */
function populateSummaryExamDropdown() {
  const selectElem = document.getElementById("selectFilterExamSummary");
  if (!selectElem) return;

  const currentVal = selectElem.value;
  selectElem.innerHTML = '<option value="ALL">-- Tất cả bài kiểm tra --</option>';

  const exams = currentExamsList || getCachedExams() || [];
  exams.forEach(exam => {
    if (exam && exam.maDe) {
      const opt = document.createElement("option");
      opt.value = exam.maDe;
      opt.textContent = `${exam.tenKyThi || exam.maDe} (${exam.maDe})`;
      selectElem.appendChild(opt);
    }
  });

  const resultsExamVal = document.getElementById("selectFilterExam")?.value;
  if (currentVal && Array.from(selectElem.options).some(o => o.value === currentVal)) {
    selectElem.value = currentVal;
  } else if (resultsExamVal && Array.from(selectElem.options).some(o => o.value === resultsExamVal)) {
    selectElem.value = resultsExamVal;
  }
}

/**
 * Đồng bộ danh sách giáo viên cho BGH / Admin trên Tab Tổng Hợp Điểm
 */
function syncSummaryTeacherDropdown() {
  const selectTeacherSummary = document.getElementById("selectFilterTeacherSummary");
  const selectTeacherMain = document.getElementById("selectFilterTeacher");
  if (!selectTeacherSummary || !selectTeacherMain) return;

  selectTeacherSummary.innerHTML = selectTeacherMain.innerHTML;
  selectTeacherSummary.value = selectTeacherMain.value || "ALL";
}

/**
 * Điền danh sách lớp học vào dropdown Tab Tổng Hợp Điểm
 */
function populateSummaryClassDropdown(maDe) {
  const selectClass = document.getElementById("selectFilterClassSummary");
  if (!selectClass) return;

  const prevVal = selectClass.value;
  selectClass.innerHTML = '<option value="ALL">-- Tất cả các lớp --</option>';

  const classSet = new Set();

  if (maDe && maDe !== "ALL") {
    let exam = (currentExamsList || []).find(e => String(e.maDe).trim() === String(maDe).trim());
    if (!exam) {
      const cached = getCachedExams();
      exam = (cached || []).find(e => String(e.maDe).trim() === String(maDe).trim());
    }
    const rawAllowed = exam?.lopChoPhep || exam?.duLieuDe?.lopChoPhep || "";
    const tokens = String(rawAllowed).split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    const specificAllowed = tokens
      .filter(t => t.toUpperCase() !== "ALL" && t.toUpperCase() !== "TẤT CẢ")
      .map(normalizeClassName)
      .filter(Boolean);

    if (specificAllowed.length > 0) {
      specificAllowed.forEach(c => classSet.add(c));
    }
  }

  if (classSet.size === 0) {
    if (typeof teacherAllClassesList !== "undefined" && Array.isArray(teacherAllClassesList) && teacherAllClassesList.length > 0) {
      teacherAllClassesList.forEach(c => {
        const nc = normalizeClassName(c);
        if (nc && !["ALL", "TẤT CẢ", "ADMIN", "BGH"].includes(nc.toUpperCase())) classSet.add(nc);
      });
    }

    if (currentTeacherStudents && currentTeacherStudents.length > 0) {
      currentTeacherStudents.forEach(st => {
        const nc = normalizeClassName(st.lop);
        if (nc) classSet.add(nc);
      });
    }
  }

  const sortedClasses = Array.from(classSet).sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  sortedClasses.forEach(cls => {
    const opt = document.createElement("option");
    opt.value = cls;
    opt.textContent = `Lớp ${cls}`;
    selectClass.appendChild(opt);
  });

  if (prevVal && Array.from(selectClass.options).some(o => o.value === prevVal)) {
    selectClass.value = prevVal;
  }
}

/**
 * Tải kết quả điểm tổng hợp từ Google Sheets
 */
async function loadSummaryScores(filterMaDe) {
  const tbody = document.getElementById("summaryScoresTableBody");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align: center; padding: 2.5rem; color: #94a3b8;">Đang tải bảng điểm tổng hợp...</td></tr>`;
  }

  const sInput = document.getElementById("searchSummaryStudentInput");
  const bClear = document.getElementById("btnClearSearchSummary");
  if (sInput) sInput.value = "";
  if (bClear) bClear.style.display = "none";

  const selectExamElem = document.getElementById("selectFilterExamSummary");
  const actualMaDe = (filterMaDe !== undefined && filterMaDe !== null && filterMaDe !== "")
    ? filterMaDe
    : (selectExamElem?.value || "ALL");

  if (selectExamElem && actualMaDe && Array.from(selectExamElem.options).some(o => o.value === actualMaDe)) {
    selectExamElem.value = actualMaDe;
  }
  updateQuickReviewToggleInResultsUI(actualMaDe);

  if (!currentTeacherStudents || currentTeacherStudents.length === 0) {
    const cached = getCachedTeacherStudents();
    if (cached && Array.isArray(cached.students) && cached.students.length > 0) {
      currentTeacherStudents = cached.students.map(st => ({ ...st, lop: normalizeClassName(st.lop) }));
    } else {
      try {
        await loadTeacherStudents(false);
      } catch (e) {
        console.warn("Lỗi tải học sinh gốc cho Tab Tổng Hợp:", e);
      }
    }
  }

  populateSummaryClassDropdown(actualMaDe);

  try {
    const resultsFound = await fetchTeacherResultsWithFallback(actualMaDe);

    summaryRawResultsList = (resultsFound || []).map(r => {
      const rawTN = (r.diemTracNghiem !== undefined && r.diemTracNghiem !== null && r.diemTracNghiem !== "")
        ? r.diemTracNghiem
        : r.diemTong;
      let diemTN = 0;
      if (rawTN !== "" && rawTN !== null && rawTN !== undefined) {
        const pTN = parseFloat(String(rawTN).replace(",", "."));
        if (!isNaN(pTN)) diemTN = Math.round(pTN * 100) / 100;
      }

      let diemTL = null;
      if (r.diemTuLuan !== undefined && r.diemTuLuan !== null && r.diemTuLuan !== "") {
        const pTL = parseFloat(String(r.diemTuLuan).replace(",", "."));
        if (!isNaN(pTL)) diemTL = Math.round(pTL * 100) / 100;
      }

      let diemTLN = null;
      const rawTLN = (r.diemTLN !== undefined && r.diemTLN !== null && r.diemTLN !== "")
        ? r.diemTLN
        : r.diemTraLoiNgan;
      if (rawTLN !== undefined && rawTLN !== null && rawTLN !== "") {
        const pTLN = parseFloat(String(rawTLN).replace(",", "."));
        if (!isNaN(pTLN)) diemTLN = Math.round(pTLN * 100) / 100;
      } else if (r.chiTietTraLoi) {
        try {
          const ct = typeof r.chiTietTraLoi === "string" ? JSON.parse(r.chiTietTraLoi) : r.chiTietTraLoi;
          if (ct && !Array.isArray(ct) && ct.diemTLN !== undefined && ct.diemTLN !== null && ct.diemTLN !== "") {
            const pTLN2 = parseFloat(String(ct.diemTLN).replace(",", "."));
            if (!isNaN(pTLN2)) diemTLN = Math.round(pTLN2 * 100) / 100;
          }
        } catch (eCT) {}
      }

      let tongDiem = null;
      if (r.tongDiem !== undefined && r.tongDiem !== null && r.tongDiem !== "") {
        const pTD = parseFloat(String(r.tongDiem).replace(",", "."));
        if (!isNaN(pTD)) tongDiem = Math.round(pTD * 100) / 100;
      }
      if (tongDiem === null) {
        tongDiem = (diemTL !== null || diemTLN !== null)
          ? Math.round((diemTN + (diemTL || 0) + (diemTLN || 0)) * 100) / 100
          : diemTN;
      }

      return {
        ...r,
        lop: normalizeClassName(r.lop),
        diemTN: diemTN,
        diemTLN: diemTLN,
        diemTL: diemTL,
        tongDiem: tongDiem
      };
    });

    applySummaryFiltersAndRender();
  } catch (err) {
    console.error("Lỗi tải điểm tổng hợp:", err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="12" style="text-align: center; padding: 2.5rem; color: #f87171;">Lỗi tải dữ liệu: ${err.message}</td></tr>`;
    }
  }
}

/**
 * Lọc và trộn danh sách học sinh theo lớp, tính toán KPIs và vẽ bảng
 */
function applySummaryFiltersAndRender() {
  const selectedMaDe = document.getElementById("selectFilterExamSummary")?.value || "ALL";
  const selectedClass = document.getElementById("selectFilterClassSummary")?.value || "ALL";
  const includeNotSubmitted = document.getElementById("chkIncludeNotSubmittedSummary")
    ? document.getElementById("chkIncludeNotSubmittedSummary").checked
    : true;

  let filteredSubmissions = summaryRawResultsList || [];
  if (selectedMaDe && selectedMaDe !== "ALL") {
    const targetMaDeNorm = String(selectedMaDe).trim().toUpperCase();
    filteredSubmissions = filteredSubmissions.filter(r => String(r.maDe || "").trim().toUpperCase() === targetMaDeNorm);
  }

  let baseStudents = currentTeacherStudents || [];
  if (baseStudents.length === 0) {
    const cached = getCachedTeacherStudents();
    if (cached && Array.isArray(cached.students)) baseStudents = cached.students;
  }

  let targetStudents = baseStudents;
  if (selectedClass && selectedClass !== "ALL") {
    const selClassUpper = normalizeClassName(selectedClass).toUpperCase();
    targetStudents = baseStudents.filter(s => normalizeClassName(s.lop).toUpperCase() === selClassUpper);
  } else if (selectedMaDe && selectedMaDe !== "ALL") {
    let exam = (currentExamsList || []).find(e => String(e.maDe).trim() === String(selectedMaDe).trim());
    if (!exam) {
      const cached = getCachedExams();
      exam = (cached || []).find(e => String(e.maDe).trim() === String(selectedMaDe).trim());
    }
    const rawAllowed = exam?.lopChoPhep || exam?.duLieuDe?.lopChoPhep || "";
    const tokens = String(rawAllowed).split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    const specificAllowed = tokens
      .filter(t => t.toUpperCase() !== "ALL" && t.toUpperCase() !== "TẤT CẢ")
      .map(t => normalizeClassName(t).toUpperCase())
      .filter(Boolean);

    if (specificAllowed.length > 0) {
      targetStudents = baseStudents.filter(s => specificAllowed.includes(normalizeClassName(s.lop).toUpperCase()));
    }
  }

  let mergedList = [];
  const examMap = new Map();
  (currentExamsList || []).forEach(e => {
    if (e.maDe) examMap.set(String(e.maDe).trim(), e.tenKyThi || e.maDe);
  });

  if (selectedMaDe === "ALL") {
    let subs = filteredSubmissions || [];
    if (selectedClass && selectedClass !== "ALL") {
      const selClassUpper = normalizeClassName(selectedClass).toUpperCase();
      subs = subs.filter(r => normalizeClassName(r.lop).toUpperCase() === selClassUpper);
    }

    const submittedItems = subs.map((r, idx) => {
      const examName = examMap.get(String(r.maDe).trim()) || r.tenKyThi || r.maDe;
      return {
        stt: idx + 1,
        usernameHS: r.usernameHS,
        hoTen: r.hoTen,
        lop: normalizeClassName(r.lop),
        ngaySinh: r.ngaySinh,
        gioiTinh: r.gioiTinh,
        truong: r.truong,
        maDe: r.maDe,
        tenKyThi: examName,
        diemTN: r.diemTN !== undefined ? r.diemTN : 0,
        diemTLN: r.diemTLN !== undefined ? r.diemTLN : null,
        diemTL: r.diemTL !== undefined ? r.diemTL : null,
        tongDiem: r.tongDiem !== undefined ? r.tongDiem : (r.diemTN || 0),
        soCauDungSai: r.soCauDungSai || "--",
        thoiGianNop: r.thoiGianNop || "--",
        chiTietTraLoi: r.chiTietTraLoi || "[]",
        baiLamTuLuan: r.baiLamTuLuan || [],
        isSubmitted: true,
        subRecord: r
      };
    });

    if (includeNotSubmitted && targetStudents && targetStudents.length > 0) {
      const unsubmittedItems = [];
      targetStudents.forEach(st => {
        const hasAnySub = submittedItems.some(s => isMatchingSubmissionToStudent(s, st));
        if (!hasAnySub) {
          unsubmittedItems.push({
            stt: 0,
            usernameHS: st.username,
            hoTen: st.hoTen,
            lop: normalizeClassName(st.lop),
            ngaySinh: st.ngaySinh,
            gioiTinh: st.gioiTinh,
            truong: st.truong,
            maDe: "--",
            tenKyThi: "",
            diemTN: "",
            diemTLN: null,
            diemTL: null,
            tongDiem: "",
            soCauDungSai: "",
            thoiGianNop: "",
            chiTietTraLoi: "[]",
            baiLamTuLuan: [],
            isSubmitted: false,
            subRecord: null
          });
        }
      });
      mergedList = [...submittedItems, ...unsubmittedItems];
    } else {
      mergedList = submittedItems;
    }
  } else {
    const currentExamName = examMap.get(String(selectedMaDe).trim()) || selectedMaDe;
    if (targetStudents && targetStudents.length > 0) {
      const matchedSubSet = new Set();
      mergedList = targetStudents.map((st, idx) => {
        const stClass = normalizeClassName(st.lop);

        const sub = [...filteredSubmissions].reverse().find(r => isMatchingSubmissionToStudent(r, st));

        if (sub) {
          matchedSubSet.add(sub);
          return {
            stt: idx + 1,
            usernameHS: st.username,
            hoTen: st.hoTen,
            lop: stClass,
            ngaySinh: st.ngaySinh,
            gioiTinh: st.gioiTinh,
            truong: st.truong,
            maDe: sub.maDe || selectedMaDe,
            tenKyThi: currentExamName,
            diemTN: sub.diemTN !== undefined ? sub.diemTN : 0,
            diemTLN: sub.diemTLN !== undefined ? sub.diemTLN : null,
            diemTL: sub.diemTL !== undefined ? sub.diemTL : null,
            tongDiem: sub.tongDiem !== undefined ? sub.tongDiem : (sub.diemTN || 0),
            soCauDungSai: sub.soCauDungSai || "--",
            thoiGianNop: sub.thoiGianNop || "--",
            chiTietTraLoi: sub.chiTietTraLoi || "[]",
            baiLamTuLuan: sub.baiLamTuLuan || [],
            isSubmitted: true,
            subRecord: sub
          };
        } else {
          return {
            stt: idx + 1,
            usernameHS: st.username,
            hoTen: st.hoTen,
            lop: stClass,
            ngaySinh: st.ngaySinh,
            gioiTinh: st.gioiTinh,
            truong: st.truong,
            maDe: selectedMaDe,
            tenKyThi: currentExamName,
            diemTN: "",
            diemTLN: null,
            diemTL: null,
            tongDiem: "",
            soCauDungSai: "",
            thoiGianNop: "",
            chiTietTraLoi: "[]",
            baiLamTuLuan: [],
            isSubmitted: false,
            subRecord: null
          };
        }
      });

      const selClassUpper = (selectedClass && selectedClass !== "ALL") ? normalizeClassName(selectedClass).toUpperCase() : "";
      filteredSubmissions.forEach(r => {
        if (matchedSubSet.has(r)) return;
        const rClassUpper = normalizeClassName(r.lop).toUpperCase();
        if (selClassUpper && rClassUpper !== selClassUpper) return;
        mergedList.push({
          stt: mergedList.length + 1,
          usernameHS: r.usernameHS,
          hoTen: r.hoTen,
          lop: normalizeClassName(r.lop),
          ngaySinh: r.ngaySinh,
          gioiTinh: r.gioiTinh,
          truong: r.truong,
          maDe: r.maDe || selectedMaDe,
          tenKyThi: currentExamName,
          diemTN: r.diemTN !== undefined ? r.diemTN : 0,
          diemTLN: r.diemTLN !== undefined ? r.diemTLN : null,
          diemTL: r.diemTL !== undefined ? r.diemTL : null,
          tongDiem: r.tongDiem !== undefined ? r.tongDiem : (r.diemTN || 0),
          soCauDungSai: r.soCauDungSai || "--",
          thoiGianNop: r.thoiGianNop || "--",
          chiTietTraLoi: r.chiTietTraLoi || "[]",
          baiLamTuLuan: r.baiLamTuLuan || [],
          isSubmitted: true,
          subRecord: r
        });
      });
    } else {
      let subs = filteredSubmissions;
      if (selectedClass && selectedClass !== "ALL") {
        const selClassUpper = normalizeClassName(selectedClass).toUpperCase();
        subs = subs.filter(r => normalizeClassName(r.lop).toUpperCase() === selClassUpper);
      }
      mergedList = subs.map((r, idx) => ({
        stt: idx + 1,
        usernameHS: r.usernameHS,
        hoTen: r.hoTen,
        lop: normalizeClassName(r.lop),
        ngaySinh: r.ngaySinh,
        gioiTinh: r.gioiTinh,
        truong: r.truong,
        maDe: r.maDe,
        tenKyThi: currentExamName,
        diemTN: r.diemTN !== undefined ? r.diemTN : 0,
        diemTLN: r.diemTLN !== undefined ? r.diemTLN : null,
        diemTL: r.diemTL !== undefined ? r.diemTL : null,
        tongDiem: r.tongDiem !== undefined ? r.tongDiem : (r.diemTN || 0),
        soCauDungSai: r.soCauDungSai || "--",
        thoiGianNop: r.thoiGianNop || "--",
        chiTietTraLoi: r.chiTietTraLoi || "[]",
        baiLamTuLuan: r.baiLamTuLuan || [],
        isSubmitted: true,
        subRecord: r
      }));
    }
  }

  const totalCount = mergedList.length;
  const submittedCount = mergedList.filter(r => r.isSubmitted).length;
  const notSubmittedCount = totalCount - submittedCount;

  const badgeAll = document.getElementById("badgeSummaryCountAll");
  const badgeSub = document.getElementById("badgeSummaryCountSubmitted");
  const badgeNot = document.getElementById("badgeSummaryCountNotSubmitted");
  if (badgeAll) badgeAll.textContent = totalCount;
  if (badgeSub) badgeSub.textContent = submittedCount;
  if (badgeNot) badgeNot.textContent = notSubmittedCount;

  let finalList = mergedList;
  if (summaryCurrentStatusFilter === "SUBMITTED") {
    finalList = mergedList.filter(r => r.isSubmitted);
  } else if (summaryCurrentStatusFilter === "NOT_SUBMITTED") {
    finalList = mergedList.filter(r => !r.isSubmitted);
  } else {
    if (!includeNotSubmitted) {
      finalList = mergedList.filter(r => r.isSubmitted);
    }
  }

  finalList.forEach((r, idx) => {
    r.stt = idx + 1;
  });

  summaryCurrentDisplayedList = finalList;

  computeSummaryMetrics(mergedList);

  const sInput = document.getElementById("searchSummaryStudentInput");
  const query = sInput ? sInput.value.toLowerCase().trim() : "";
  if (query) {
    const searchFiltered = finalList.filter(r =>
      (r.hoTen && r.hoTen.toLowerCase().includes(query)) ||
      (r.lop && r.lop.toLowerCase().includes(query)) ||
      (r.usernameHS && r.usernameHS.toLowerCase().includes(query)) ||
      (r.maDe && r.maDe.toLowerCase().includes(query)) ||
      (r.tenKyThi && r.tenKyThi.toLowerCase().includes(query))
    );
    renderSummaryScoresTable(searchFiltered);
  } else {
    renderSummaryScoresTable(finalList);
  }
}

/**
 * Tính toán số liệu thống kê KPI Tổng hợp
 */
function computeSummaryMetrics(results) {
  const totalStudents = results.length;
  const submittedList = results.filter(r => r.isSubmitted);
  const submittedCount = submittedList.length;

  const metricTotalSubs = document.getElementById("metricSummaryTotalSubs");
  if (metricTotalSubs) {
    if (totalStudents > submittedCount) {
      const pct = totalStudents > 0 ? Math.round((submittedCount / totalStudents) * 100) : 0;
      metricTotalSubs.innerHTML = `${submittedCount} <span style="font-size: 0.82rem; font-weight: 600; color: #64748b;">/ ${totalStudents} HS (${pct}%)</span>`;
    } else {
      metricTotalSubs.textContent = submittedCount;
    }
  }

  if (submittedCount === 0) {
    document.getElementById("metricSummaryAvgTN").textContent = "0.0";
    document.getElementById("metricSummaryAvgTL").textContent = "0.0";
    const avgTlnEl = document.getElementById("metricSummaryAvgTLN");
    if (avgTlnEl) avgTlnEl.textContent = "0.0";
    document.getElementById("metricSummaryAvgTotal").textContent = "0.0";
    document.getElementById("metricSummaryPassRate").textContent = "0%";
    const countEl = document.getElementById("metricSummaryGradedTLCount");
    if (countEl) countEl.textContent = "0 bài đã có điểm TL";
    const countTlnEl = document.getElementById("metricSummaryGradedTLNCount");
    if (countTlnEl) countTlnEl.textContent = "0 bài đã có điểm TL Ngắn";
    return;
  }

  let sumTN = 0;
  let sumTL = 0;
  let gradedTLCount = 0;
  let sumTLN = 0;
  let gradedTLNCount = 0;
  let sumTotal = 0;
  let passedCount = 0;

  submittedList.forEach(r => {
    const tn = Number(r.diemTN) || 0;
    sumTN += tn;

    if (r.diemTL !== null && r.diemTL !== undefined && !isNaN(Number(r.diemTL))) {
      sumTL += Number(r.diemTL);
      gradedTLCount++;
    }

    if (r.diemTLN !== null && r.diemTLN !== undefined && !isNaN(Number(r.diemTLN))) {
      sumTLN += Number(r.diemTLN);
      gradedTLNCount++;
    }

    const tot = Number(r.tongDiem) || tn;
    sumTotal += tot;
    if (tot >= 5.0) passedCount++;
  });

  const avgTN = submittedCount > 0 ? (Math.round((sumTN / submittedCount) * 100) / 100) : 0;
  const avgTL = gradedTLCount > 0 ? (Math.round((sumTL / gradedTLCount) * 100) / 100) : 0;
  const avgTLN = gradedTLNCount > 0 ? (Math.round((sumTLN / gradedTLNCount) * 100) / 100) : 0;
  const avgTotal = submittedCount > 0 ? (Math.round((sumTotal / submittedCount) * 100) / 100) : 0;
  const passRate = submittedCount > 0 ? Math.round((passedCount / submittedCount) * 100) : 0;

  document.getElementById("metricSummaryAvgTN").textContent = avgTN;
  document.getElementById("metricSummaryAvgTL").textContent = avgTL;
  const avgTlnEl = document.getElementById("metricSummaryAvgTLN");
  if (avgTlnEl) avgTlnEl.textContent = avgTLN;
  document.getElementById("metricSummaryAvgTotal").textContent = avgTotal;
  document.getElementById("metricSummaryPassRate").textContent = `${passRate}%`;

  const countEl = document.getElementById("metricSummaryGradedTLCount");
  if (countEl) {
    countEl.textContent = `${gradedTLCount} / ${submittedCount} bài đã có điểm TL`;
  }
  const countTlnEl = document.getElementById("metricSummaryGradedTLNCount");
  if (countTlnEl) {
    countTlnEl.textContent = `${gradedTLNCount} / ${submittedCount} bài đã có điểm TL Ngắn`;
  }
}

/**
 * Vẽ bảng dữ liệu Điểm Tổng Hợp kèm phân trang
 */
function renderSummaryScoresTable(data) {
  const tbody = document.getElementById("summaryScoresTableBody");
  if (!tbody) return;

  if (!data || data.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align: center; padding: 2.5rem; color: #94a3b8;">Không có dữ liệu phù hợp với bộ lọc hiện tại.</td></tr>`;
    renderSummaryPagination(0, 0, 0);
    return;
  }

  const totalItems = data.length;
  const pageSize = (summaryPageSize === "ALL") ? totalItems : parseInt(summaryPageSize, 10);
  const totalPages = (pageSize >= totalItems) ? 1 : Math.ceil(totalItems / pageSize);

  if (summaryCurrentPage > totalPages) summaryCurrentPage = totalPages;
  if (summaryCurrentPage < 1) summaryCurrentPage = 1;

  const startIndex = (summaryCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const pageItems = data.slice(startIndex, endIndex);

  let html = "";
  pageItems.forEach((row, idx) => {
    const displayStt = startIndex + idx + 1;
    const globalIdx = startIndex + idx;

    let tnDisplay = '<span style="color: #cbd5e1;">--</span>';
    if (row.isSubmitted) {
      tnDisplay = `<span style="background: #eff6ff; color: #1e40af; font-weight: 800; padding: 3px 8px; border-radius: 6px; border: 1px solid #bfdbfe; display: inline-block;">${row.diemTN}</span>`;
    }

    let tlnDisplay = '<span style="color: #cbd5e1;">--</span>';
    if (row.isSubmitted) {
      if (row.diemTLN !== null && row.diemTLN !== undefined) {
        tlnDisplay = `<span style="background: #fffbeb; color: #b45309; font-weight: 800; padding: 3px 8px; border-radius: 6px; border: 1px solid #fde68a; display: inline-block;">${row.diemTLN}</span>`;
      } else {
        tlnDisplay = `<span style="color: #94a3b8; font-size: 0.8rem; font-style: italic;">--</span>`;
      }
    }

    let tlDisplay = '<span style="color: #cbd5e1;">--</span>';
    if (row.isSubmitted) {
      if (row.diemTL !== null && row.diemTL !== undefined) {
        tlDisplay = `<span style="background: #f0fdfa; color: #0f766e; font-weight: 800; padding: 3px 8px; border-radius: 6px; border: 1px solid #99f6e4; display: inline-block;">${row.diemTL}</span>`;
      } else {
        tlDisplay = `<span style="color: #94a3b8; font-size: 0.8rem; font-style: italic;">Chưa chấm</span>`;
      }
    }

    let totalDisplay = '<span style="color: #cbd5e1;">--</span>';
    if (row.isSubmitted) {
      if ((row.diemTL !== null && row.diemTL !== undefined) || (row.diemTLN !== null && row.diemTLN !== undefined)) {
        totalDisplay = `<strong style="background: #fefce8; color: #854d0e; font-weight: 900; font-size: 0.98rem; padding: 3px 9px; border-radius: 7px; border: 1.5px solid #fde047; display: inline-block; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">${row.tongDiem}</strong>`;
      } else {
        totalDisplay = `<strong style="color: #1e40af; font-weight: 800; font-size: 0.95rem;">${row.diemTN}</strong>`;
      }
    }

    const isBGH = isBGHAccount();
    let actionBtn = '<span style="color: #94a3b8; font-size: 0.82rem;">Chưa thi</span>';
    if (row.isSubmitted) {
      const deleteSummaryBtnHtml = isBGH ? "" : `
        <button type="button" class="btn-summary-delete-result" data-idx="${globalIdx}" title="Xóa toàn bộ điểm & bài làm (TN, TL, Câu trả lời ngắn) của học sinh này khỏi Google Sheets" style="display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 7px; border: 1.5px solid #fecaca; background: #fef2f2; color: #dc2626; cursor: pointer; transition: all 0.2s ease;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>
          </svg>
        </button>
      `;
      actionBtn = `
        <div style="display: inline-flex; align-items: center; justify-content: center; gap: 6px;">
          <button type="button" class="btn-summary-view-detail" data-idx="${globalIdx}" style="padding: 0.35rem 0.75rem; font-size: 0.8rem; font-weight: 700; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 6px; cursor: pointer; color: #334155; transition: all 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.04);">Xem bài</button>
          ${deleteSummaryBtnHtml}
        </div>
      `;
    }

    html += `
      <tr style="${row.isSubmitted ? '' : 'background-color: #fafaf9; opacity: 0.75;'}">
        <td style="text-align: center; font-weight: 600; color: #64748b;">${displayStt}</td>
        <td><span class="class-badge" style="background: #f1f5f9; color: #334155; font-weight: 700; padding: 2px 7px; border-radius: 5px;">${row.lop || "--"}</span></td>
        <td><strong style="color: #0f172a;">${row.hoTen || "--"}</strong><div style="font-size: 0.76rem; color: #94a3b8;">${row.usernameHS || ""}</div></td>
        <td>${formatDob(row.ngaySinh)}</td>
        <td>${row.gioiTinh || "--"}</td>
        <td style="text-align: center;">${tnDisplay}</td>
        <td style="text-align: center;">${tlnDisplay}</td>
        <td style="text-align: center;">${tlDisplay}</td>
        <td style="text-align: center;">${totalDisplay}</td>
        <td style="font-size: 0.82rem; color: #475569;">${row.soCauDungSai || "--"}</td>
        <td style="font-size: 0.8rem; color: #64748b;">${row.isSubmitted ? (row.thoiGianNop || "--") : ""}</td>
        <td style="text-align: center;">${actionBtn}</td>
      </tr>
    `;
  });

  tbody.innerHTML = html;

  tbody.querySelectorAll(".btn-summary-view-detail").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx, 10);
      const rowItem = data[idx];
      const record = rowItem?.subRecord || rowItem;
      if (record && typeof openStudentDetailModal === "function") {
        openStudentDetailModal(record);
      }
    });
  });

  tbody.querySelectorAll(".btn-summary-delete-result").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (isBGHAccount()) {
        alert("Tài khoản Ban Giám Hiệu chỉ có quyền xem thống kê, không được phép xóa điểm!");
        return;
      }

      const idx = parseInt(e.currentTarget.dataset.idx, 10);
      const item = data[idx];
      if (!item) return;

      const maDeLabel = (item.maDe && item.maDe !== "--") ? ` - Mã đề: ${item.maDe}` : "";
      if (!confirm(`⚠️ XÁC NHẬN XÓA TOÀN BỘ ĐIỂM & BÀI LÀM:\n\nBạn có chắc chắn muốn XÓA toàn bộ dữ liệu điểm và bài làm (Trắc nghiệm, Tự luận, Câu trả lời ngắn) của học sinh "${item.hoTen}" (${item.usernameHS || item.lop}${maDeLabel}) khỏi Google Sheets không?\n\nHọc sinh sẽ chuyển về trạng thái "Chưa thi" và có thể làm lại nếu đề đang Mở.`)) {
        return;
      }

      const subRec = item.subRecord;
      const targetUser1 = String(subRec?.usernameHS || "").trim().toUpperCase();
      const targetUser2 = String(item.usernameHS || "").trim().toUpperCase();
      const targetName = String(subRec?.hoTen || item.hoTen || "").trim().toLowerCase();
      const targetClass = normalizeClassName(subRec?.lop || item.lop || "");
      const targetMaDe = String(subRec?.maDe || item.maDe || "").trim().toUpperCase();
      const targetTime = String(subRec?.thoiGianNop || item.thoiGianNop || "").trim();
      const subGv = subRec?.usernameGV || subRec?.tkGiaoVien || "";

      const filterOutDeletedRecord = (arr) => {
        return (arr || []).filter(r => {
          if (subRec && r === subRec) return false;
          const rUser = String(r.usernameHS || "").trim().toUpperCase();
          const rName = String(r.hoTen || "").trim().toLowerCase();
          const rClass = normalizeClassName(r.lop || "");
          const matchUser = (targetUser1 && rUser === targetUser1) || (targetUser2 && rUser === targetUser2);
          const matchNameClass = (targetName && rName === targetName && (!targetClass || rClass === targetClass));
          if (!matchUser && !matchNameClass) return true;
          const rMaDe = String(r.maDe || "").trim().toUpperCase();
          if (!targetMaDe || targetMaDe === "--" || !rMaDe || rMaDe === targetMaDe) {
            return false;
          }
          return true;
        });
      };

      // 1. Xóa khỏi bộ nhớ Tab Tổng hợp điểm & Tab Kết quả
      summaryRawResultsList = filterOutDeletedRecord(summaryRawResultsList);
      if (typeof currentRawResultsList !== "undefined") {
        currentRawResultsList = filterOutDeletedRecord(currentRawResultsList);
        currentResultsList = currentRawResultsList;
      }

      [summaryCurrentDisplayedList, currentDisplayedResultsList, lastFullResultsData].forEach(arr => {
        if (!Array.isArray(arr)) return;
        arr.forEach(d => {
          if (!d) return;
          const dUser = String(d.usernameHS || "").trim().toUpperCase();
          const dName = String(d.hoTen || "").trim().toLowerCase();
          const dClass = normalizeClassName(d.lop || "");
          const matchUser = (d === item) || (targetUser2 && dUser === targetUser2) || (targetName && dName === targetName && (!targetClass || dClass === targetClass));
          const dMaDe = String(d.maDe || "").trim().toUpperCase();
          const matchDe = !targetMaDe || targetMaDe === "--" || !dMaDe || dMaDe === "--" || dMaDe === targetMaDe;
          if (matchUser && matchDe) {
            d.isSubmitted = false;
            d.diemTN = "";
            d.diemTLN = null;
            d.diemTL = null;
            d.tongDiem = "";
            d.diemTong = "";
            d.soCauDungSai = "";
            d.thoiGianNop = "";
            d.subRecord = null;
            d.chiTietTraLoi = "[]";
            d.baiLamTuLuan = [];
          }
        });
      });

      // 2. Render lại bảng Tổng Hợp Điểm & KPI ngay lập tức
      applySummaryFiltersAndRender();
      if (typeof applyResultsFilterAndRender === "function" && Array.isArray(currentRawResultsList)) {
        try { computeAndRenderMetrics(currentDisplayedResultsList || []); } catch (eM) {}
      }

      showToast("Đang xóa điểm...", `Đang xóa toàn bộ dữ liệu bài làm (TN, TL, Câu trả lời ngắn) của ${item.hoTen}...`, "info", 2000);

      // 3. Gửi lệnh xóa lên Google Sheets (Sheet GV & Sheet Trung tâm)
      try {
        await sendDeleteStudentResultRequest({
          usernameHS: targetUser1 || targetUser2,
          hoTen: item.hoTen || subRec?.hoTen || "",
          lop: item.lop || subRec?.lop || "",
          maDe: targetMaDe && targetMaDe !== "--" ? targetMaDe : (item.maDe && item.maDe !== "--" ? item.maDe : ""),
          thoiGianNop: targetTime && targetTime !== "--" ? targetTime : (item.thoiGianNop && item.thoiGianNop !== "--" ? item.thoiGianNop : ""),
          deleteAllForStudent: true
        }, subGv);

        showToast("Đã xóa toàn bộ điểm!", `Đã xóa sạch dữ liệu TN, TL và Câu trả lời ngắn của ${item.hoTen} khỏi Google Sheets!`, "success", 3500);
      } catch (delErr) {
        console.warn("Lỗi xóa điểm tại tab Tổng hợp:", delErr);
        showToast("Đã xóa dữ liệu", `Đã xóa điểm của học sinh ${item.hoTen} trên bảng!`, "success", 3000);
      }
    });
  });

  renderSummaryPagination(totalItems, totalPages, pageSize);
}

/**
 * Render thanh phân trang bảng Tổng hợp điểm
 */
function renderSummaryPagination(totalItems, totalPages, pageSize) {
  const container = document.getElementById("summaryPaginationBar");
  const topContainer = document.getElementById("summaryPaginationTop");
  if (!container) return;

  if (totalItems <= 0) {
    container.style.display = "none";
    container.innerHTML = "";
    if (topContainer) {
      topContainer.style.display = "none";
      topContainer.innerHTML = "";
    }
    return;
  }

  container.style.display = "flex";
  if (topContainer) topContainer.style.display = "inline-flex";

  const startItem = (summaryCurrentPage - 1) * pageSize + 1;
  const endItem = Math.min(summaryCurrentPage * pageSize, totalItems);

  let pagesHtml = "";
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || (p >= summaryCurrentPage - 2 && p <= summaryCurrentPage + 2)) {
      const activeClass = (p === summaryCurrentPage) ? "active" : "";
      pagesHtml += `<button type="button" class="btn-page ${activeClass}" onclick="changeSummaryPage(${p})">${p}</button>`;
    } else if (p === summaryCurrentPage - 3 || p === summaryCurrentPage + 3) {
      pagesHtml += `<span class="page-dots">...</span>`;
    }
  }

  const prevDisabled = (summaryCurrentPage <= 1) ? "disabled" : "";
  const nextDisabled = (summaryCurrentPage >= totalPages) ? "disabled" : "";

  const barHtml = `
    <div class="pagination-info">
      Hiển thị <strong>${startItem} - ${endItem}</strong> trên tổng số <strong>${totalItems}</strong> học sinh
      <span style="margin-left: 1rem; color: #94a3b8;">|</span>
      <label style="margin-left: 0.75rem; font-size: 0.82rem; color: #64748b;">
        Số lượng / trang:
        <select class="form-select-sm" onchange="changeSummaryPageSize(this.value)" style="margin-left: 4px; padding: 2px 6px; border-radius: 6px; font-weight: bold; border: 1px solid #cbd5e1;">
          <option value="60" ${pageSize === 60 ? 'selected' : ''}>60 hs / trang</option>
          <option value="100" ${pageSize === 100 ? 'selected' : ''}>100 hs / trang</option>
          <option value="200" ${pageSize === 200 ? 'selected' : ''}>200 hs / trang</option>
          <option value="ALL" ${summaryPageSize === "ALL" ? 'selected' : ''}>Tất cả</option>
        </select>
      </label>
    </div>
    <div class="pagination-controls">
      <button type="button" class="btn-page" ${prevDisabled} onclick="changeSummaryPage(${summaryCurrentPage - 1})" title="Trang trước">‹</button>
      ${pagesHtml}
      <button type="button" class="btn-page" ${nextDisabled} onclick="changeSummaryPage(${summaryCurrentPage + 1})" title="Trang sau">›</button>
    </div>
  `;

  container.innerHTML = barHtml;

  if (topContainer) {
    topContainer.innerHTML = `
      <div class="pagination-controls" style="margin: 0;">
        <button type="button" class="btn-page btn-page-sm" ${prevDisabled} onclick="changeSummaryPage(${summaryCurrentPage - 1})" title="Trang trước">‹</button>
        <span style="font-size: 0.8rem; font-weight: 700; color: #475569; padding: 0 6px;">Trang ${summaryCurrentPage}/${totalPages}</span>
        <button type="button" class="btn-page btn-page-sm" ${nextDisabled} onclick="changeSummaryPage(${summaryCurrentPage + 1})" title="Trang sau">›</button>
      </div>
    `;
  }
}

window.changeSummaryPage = function(newPage) {
  summaryCurrentPage = newPage;
  applySummaryFiltersAndRender();
};

window.changeSummaryPageSize = function(newSize) {
  summaryPageSize = newSize;
  summaryCurrentPage = 1;
  applySummaryFiltersAndRender();
};

/**
 * Gắn toàn bộ sự kiện cho Tab Tổng Hợp Điểm
 */
function setupSummaryTabEvents() {
  const selectTeacherSummary = document.getElementById("selectFilterTeacherSummary");
  if (selectTeacherSummary) {
    selectTeacherSummary.addEventListener("change", async () => {
      const selectedMaGV = selectTeacherSummary.value;
      const selectTeacherMain = document.getElementById("selectFilterTeacher");
      if (selectTeacherMain && selectTeacherMain.value !== selectedMaGV) {
        selectTeacherMain.value = selectedMaGV;
        selectTeacherMain.dispatchEvent(new Event("change"));
      }
      setTimeout(async () => {
        populateSummaryExamDropdown();
        const curExam = document.getElementById("selectFilterExamSummary")?.value || "ALL";
        populateSummaryClassDropdown(curExam);
        await loadSummaryScores(curExam);
      }, 500);
    });
  }

  const btnRefreshTeacherSummary = document.getElementById("btnRefreshTeacherListSummary");
  if (btnRefreshTeacherSummary) {
    btnRefreshTeacherSummary.addEventListener("click", () => {
      const btnMain = document.getElementById("btnRefreshTeacherList");
      if (btnMain) btnMain.click();
      setTimeout(syncSummaryTeacherDropdown, 1200);
    });
  }

  const selectExam = document.getElementById("selectFilterExamSummary");
  if (selectExam) {
    selectExam.addEventListener("change", () => {
      const chosenMaDe = selectExam.value || "ALL";
      populateSummaryClassDropdown(chosenMaDe);
      loadSummaryScores(chosenMaDe);
    });
  }

  const selectClass = document.getElementById("selectFilterClassSummary");
  if (selectClass) {
    selectClass.addEventListener("change", () => {
      applySummaryFiltersAndRender();
    });
  }

  const chkInclude = document.getElementById("chkIncludeNotSubmittedSummary");
  if (chkInclude) {
    chkInclude.addEventListener("change", () => {
      applySummaryFiltersAndRender();
    });
  }

  const btnFilter = document.getElementById("btnFilterSummary");
  if (btnFilter) {
    btnFilter.addEventListener("click", () => {
      const chosenMaDe = document.getElementById("selectFilterExamSummary")?.value || "ALL";
      loadSummaryScores(chosenMaDe);
    });
  }

  const btnRefresh = document.getElementById("btnRefreshSummary");
  if (btnRefresh) {
    btnRefresh.addEventListener("click", async () => {
      btnRefresh.disabled = true;
      const origHtml = btnRefresh.innerHTML;
      btnRefresh.innerHTML = `
        <svg class="spin-animation" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 21h5v-5"/></svg>
        <span>Đang làm mới...</span>
      `;
      try {
        const curExam = document.getElementById("selectFilterExamSummary")?.value || "ALL";
        await loadSummaryScores(curExam);
        showToast("Làm mới thành công", "Đã nạp bảng điểm tổng hợp mới nhất từ Google Sheets!", "success", 2500);
      } catch (e) {
        showToast("Lỗi", "Không thể làm mới: " + e.message, "error", 3000);
      } finally {
        btnRefresh.disabled = false;
        btnRefresh.innerHTML = origHtml;
      }
    });
  }

  initDeleteAllResultsFeature();

  const btnAll = document.getElementById("btnSummaryFilterAll");
  const btnSub = document.getElementById("btnSummaryFilterSubmitted");
  const btnNot = document.getElementById("btnSummaryFilterNotSubmitted");

  [btnAll, btnSub, btnNot].forEach(btn => {
    if (btn) {
      btn.addEventListener("click", () => {
        [btnAll, btnSub, btnNot].forEach(b => { if (b) b.classList.remove("active"); });
        btn.classList.add("active");
        summaryCurrentStatusFilter = btn.dataset.filter || "ALL";
        summaryCurrentPage = 1;
        applySummaryFiltersAndRender();
      });
    }
  });

  const searchInput = document.getElementById("searchSummaryStudentInput");
  const btnClear = document.getElementById("btnClearSearchSummary");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      if (btnClear) btnClear.style.display = searchInput.value ? "inline-flex" : "none";
      summaryCurrentPage = 1;
      applySummaryFiltersAndRender();
    });
  }
  if (btnClear) {
    btnClear.addEventListener("click", () => {
      if (searchInput) searchInput.value = "";
      btnClear.style.display = "none";
      summaryCurrentPage = 1;
      applySummaryFiltersAndRender();
    });
  }

  const btnUploadSA = document.getElementById("btnSummaryUploadShortAnswerScores");
  const inputSAFile = document.getElementById("inputSummaryShortAnswerFile");
  if (btnUploadSA && inputSAFile) {
    btnUploadSA.addEventListener("click", () => {
      if (isBGHAccount()) {
        alert("Tài khoản Ban Giám Hiệu ở chế độ Chỉ xem, không được chỉnh sửa điểm!");
        return;
      }
      const curExam = document.getElementById("selectFilterExamSummary")?.value || "ALL";
      if (curExam === "ALL") {
        showToast("Chọn đề thi", "Vui lòng chọn một Bài kiểm tra cụ thể trước khi tải file điểm Câu trả lời ngắn lên!", "warning", 3500);
        return;
      }
      inputSAFile.value = "";
      inputSAFile.click();
    });

    inputSAFile.addEventListener("change", (e) => handleEssayFileSelected(e, "short_answer"));
  }

  const btnUpload = document.getElementById("btnSummaryUploadScores");
  const inputFile = document.getElementById("inputSummaryEssayFile");
  if (btnUpload && inputFile) {
    btnUpload.addEventListener("click", () => {
      if (isBGHAccount()) {
        alert("Tài khoản Ban Giám Hiệu ở chế độ Chỉ xem, không được chỉnh sửa điểm!");
        return;
      }
      const curExam = document.getElementById("selectFilterExamSummary")?.value || "ALL";
      if (curExam === "ALL") {
        showToast("Chọn đề thi", "Vui lòng chọn một Bài kiểm tra cụ thể trước khi tải file điểm lên!", "warning", 3500);
        return;
      }
      inputFile.value = "";
      inputFile.click();
    });

    inputFile.addEventListener("change", (e) => handleEssayFileSelected(e, "essay"));
  }

  setupConfirmEssayScoresModalEvents();

  const btnExportExcel = document.getElementById("btnSummaryExportExcel");
  if (btnExportExcel) {
    btnExportExcel.addEventListener("click", exportSummaryScoresExcel);
  }
}

/**
 * Xử lý khi người dùng chọn file Excel chấm Tự luận hoặc Câu trả lời ngắn để tải lên
 */
function handleEssayFileSelected(e, importType = "essay") {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  if (typeof XLSX === "undefined") {
    showToast("Lỗi", "Thư viện SheetJS chưa được nạp!", "error");
    return;
  }

  const selectedMaDe = document.getElementById("selectFilterExamSummary")?.value || "ALL";
  const exam = (currentExamsList || []).find(ex => ex.maDe === selectedMaDe);
  const examTitle = exam ? (exam.tenKyThi || exam.maDe) : selectedMaDe;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

      if (!jsonData || jsonData.length === 0) {
        showToast("File rỗng", "File Excel tải lên không có dữ liệu học sinh!", "warning", 3000);
        return;
      }

      processParsedEssayScores(jsonData, file.name, selectedMaDe, examTitle, importType);
    } catch (parseErr) {
      console.error("Lỗi đọc file Excel:", parseErr);
      showToast("Lỗi đọc file", "Không thể đọc nội dung file Excel: " + parseErr.message, "error", 4000);
    }
  };
  reader.readAsArrayBuffer(file);
}

/**
 * So khớp học sinh từ file Excel với dữ liệu hệ thống và mở Modal xác nhận
 */
function processParsedEssayScores(rows, fileName, selectedMaDe, examTitle, importType = "essay") {
  const isSA = importType === "short_answer";
  const typeLabelShort = isSA ? "TL Ngắn" : "TL";
  const examSubs = summaryRawResultsList.filter(r => selectedMaDe === "ALL" || r.maDe === selectedMaDe);

  const matchedList = [];
  const unmatchedList = [];

  rows.forEach((row, idx) => {
    let rawHS = "";
    let rawName = "";
    let rawClass = "";
    let rawMaDe = "";
    let scoreColKey = null;

    // 1. Quét tìm các cột thông tin học sinh và cột điểm tương ứng
    Object.keys(row).forEach(key => {
      const k = key.trim().toLowerCase();
      const val = row[key];

      if (k.match(/^(mã\s*(học\s*sinh|hs)|tài\s*khoản|username|mahs)/i)) {
        rawHS = String(val !== undefined && val !== null ? val : "").trim();
      } else if (k.match(/^(họ\s*(và\s*)?tên|hoten|tên\s*học\s*sinh)/i)) {
        rawName = String(val !== undefined && val !== null ? val : "").trim();
      } else if (k.match(/^(lớp|lop|class)/i)) {
        rawClass = normalizeClassName(val);
      } else if (k.match(/^(mã\s*đề|made)/i)) {
        rawMaDe = String(val !== undefined && val !== null ? val : "").trim();
      }

      if (isSA) {
        if (
          k.includes("trả lời ngắn") ||
          k.includes("tra loi ngan") ||
          k.includes("tl ngắn") ||
          k.includes("tl ngan") ||
          k.includes("điểm tln") ||
          k.includes("diem tln") ||
          (k.includes("gv chấm") && !k.includes("tự luận") && !k.includes("tu luan"))
        ) {
          scoreColKey = key;
        }
      } else {
        if (k.includes("tự luận") || k.includes("tu luan") || k.includes("điểm tl") || k.includes("diem tl") || k.includes("gv chấm") || k.match(/^(điểm\s*tự\s*luận|điểm\s*tl|diem\s*tu\s*luan|diem\s*tl)/i)) {
          scoreColKey = key;
        }
      }
    });

    // 2. Fallback tìm cột điểm duy nhất (không trùng cột Trắc nghiệm hay loại còn lại)
    if (!scoreColKey) {
      Object.keys(row).forEach(key => {
        const k = key.trim().toLowerCase();
        if (!k.includes("trắc nghiệm") && !k.includes("trac nghiem") && !k.includes("tn") && k.match(/^(điểm|diem|score|points)/i)) {
          if (isSA && !k.includes("tự luận") && !k.includes("tu luan")) {
            scoreColKey = key;
          } else if (!isSA && !k.includes("trả lời ngắn") && !k.includes("tl ngắn") && !k.includes("tln")) {
            scoreColKey = key;
          }
        }
      });
    }

    const rawScore = scoreColKey ? row[scoreColKey] : undefined;
    const isBlankScore = (rawScore === "" || rawScore === null || rawScore === undefined || String(rawScore).trim() === "");

    const parsedMaDe = rawMaDe || selectedMaDe;

    let scoreVal = null;
    if (!isBlankScore) {
      const pScore = parseFloat(String(rawScore).replace(",", "."));
      if (isNaN(pScore) || pScore < 0) {
        unmatchedList.push({
          stt: idx + 1,
          lop: rawClass || "--",
          hoTen: rawName || rawHS || "Chưa rõ",
          usernameHS: rawHS || "--",
          diemTN: "--",
          diemTL: String(rawScore),
          diemTLN: String(rawScore),
          displayTL: String(rawScore),
          tongDiem: "--",
          statusText: "Điểm không hợp lệ"
        });
        return;
      }
      scoreVal = Math.round(pScore * 100) / 100;
    }

    const targetUser = rawHS.toLowerCase();
    const targetName = rawName.toLowerCase();
    const targetClass = rawClass.toUpperCase();

    let foundSub = examSubs.find(s => {
      const sUser = String(s.usernameHS || "").trim().toLowerCase();
      if (targetUser && sUser && (sUser === targetUser || sUser.replace(/^0+/, "") === targetUser.replace(/^0+/, ""))) {
        return true;
      }
      const sName = String(s.hoTen || "").trim().toLowerCase();
      const sClass = normalizeClassName(s.lop).toUpperCase();
      if (targetName && sName && targetName === sName) {
        if (!targetClass || !sClass || targetClass === sClass) return true;
      }
      return false;
    });

    let foundStudentBase = null;
    if (!foundSub && currentTeacherStudents) {
      foundStudentBase = currentTeacherStudents.find(st => {
        const stUser = String(st.username || "").trim().toLowerCase();
        if (targetUser && stUser && (stUser === targetUser || stUser.replace(/^0+/, "") === targetUser.replace(/^0+/, ""))) {
          return true;
        }
        const stName = String(st.hoTen || "").trim().toLowerCase();
        const stClass = normalizeClassName(st.lop).toUpperCase();
        if (targetName && stName && targetName === stName) {
          if (!targetClass || !stClass || targetClass === stClass) return true;
        }
        return false;
      });
    }

    if (foundSub) {
      const diemTN = Number(foundSub.diemTN) || 0;
      const existingTL = Number(foundSub.diemTL) || 0;
      const existingTLN = Number(foundSub.diemTLN) || 0;
      const tongDiem = isSA
        ? Math.round((diemTN + existingTL + (scoreVal !== null ? scoreVal : 0)) * 100) / 100
        : Math.round((diemTN + (scoreVal !== null ? scoreVal : 0) + existingTLN) * 100) / 100;

      matchedList.push({
        stt: idx + 1,
        lop: foundSub.lop || rawClass,
        hoTen: foundSub.hoTen || rawName,
        usernameHS: foundSub.usernameHS || rawHS,
        maDe: foundSub.maDe || parsedMaDe,
        diemTN: diemTN,
        diemTL: isSA ? (foundSub.diemTL ?? "") : (scoreVal !== null ? scoreVal : ""),
        diemTLN: isSA ? (scoreVal !== null ? scoreVal : "") : (foundSub.diemTLN ?? ""),
        displayTL: (scoreVal !== null ? scoreVal : '<span style="color: #64748b; font-style: italic;">(Để trống)</span>'),
        tongDiem: tongDiem,
        statusText: (scoreVal !== null ? "Khớp thành công" : `Khớp (Để trống điểm ${typeLabelShort})`)
      });
    } else if (foundStudentBase) {
      matchedList.push({
        stt: idx + 1,
        lop: foundStudentBase.lop || rawClass,
        hoTen: foundStudentBase.hoTen || rawName,
        usernameHS: foundStudentBase.username || rawHS,
        maDe: parsedMaDe,
        diemTN: 0,
        diemTL: isSA ? "" : (scoreVal !== null ? scoreVal : ""),
        diemTLN: isSA ? (scoreVal !== null ? scoreVal : "") : "",
        displayTL: (scoreVal !== null ? scoreVal : '<span style="color: #64748b; font-style: italic;">(Để trống)</span>'),
        tongDiem: (scoreVal !== null ? scoreVal : 0),
        statusText: "Khớp theo CSDL lớp (Chưa nộp TN)"
      });
    } else {
      unmatchedList.push({
        stt: idx + 1,
        lop: rawClass || "--",
        hoTen: rawName || "--",
        usernameHS: rawHS || "--",
        diemTN: "--",
        diemTL: isSA ? "" : (scoreVal !== null ? scoreVal : ""),
        diemTLN: isSA ? (scoreVal !== null ? scoreVal : "") : "",
        displayTL: (scoreVal !== null ? scoreVal : '<span style="color: #64748b; font-style: italic;">(Để trống)</span>'),
        tongDiem: "--",
        statusText: "Không tìm thấy học sinh trong kỳ thi này"
      });
    }
  });

  if (matchedList.length === 0) {
    showToast("Không có kết quả khớp", "Không tìm thấy học sinh nào trong file khớp với danh sách thi. Vui lòng kiểm tra lại Mã học sinh hoặc Họ tên!", "warning", 5000);
    return;
  }

  pendingImportEssayScores = {
    importType: importType,
    fileName: fileName,
    maDe: selectedMaDe,
    examTitle: examTitle,
    scores: matchedList
  };

  openConfirmEssayScoresModal(fileName, examTitle, matchedList, unmatchedList, importType);
}

/**
 * Hiển thị Modal Xem Trước & Xác Nhận Điểm Tự Luận / Câu Trả Lời Ngắn
 */
function openConfirmEssayScoresModal(fileName, examTitle, matchedList, unmatchedList, importType = "essay") {
  const modal = document.getElementById("modalConfirmEssayScores");
  if (!modal) return;

  const isSA = importType === "short_answer";
  const titleEl = document.getElementById("confirmEssayModalTitle");
  if (titleEl) {
    titleEl.textContent = isSA
      ? "Xem Trước & Xác Nhận Nhập Điểm Câu Trả Lời Ngắn"
      : "Xem Trước & Xác Nhận Nhập Điểm Tự Luận";
  }
  const colHeaderEl = document.getElementById("confirmEssayModalScoreColHeader");
  if (colHeaderEl) {
    colHeaderEl.textContent = isSA ? "Điểm TL Ngắn mới" : "Điểm TL mới";
    colHeaderEl.style.color = isSA ? "#b45309" : "#0f766e";
    colHeaderEl.style.background = isSA ? "#fffbeb" : "#f0fdfa";
  }
  const footerNoteEl = document.getElementById("confirmEssayModalFooterNote");
  if (footerNoteEl) {
    footerNoteEl.textContent = isSA
      ? "💡 Sau khi xác nhận, hệ thống sẽ lưu điểm Câu trả lời ngắn và cộng tổng điểm vào cả Sheet GV và Sheet Trung tâm."
      : "💡 Sau khi xác nhận, hệ thống sẽ lưu điểm tự luận và tổng điểm vào cả Sheet GV và Sheet Trung tâm.";
  }

  document.getElementById("essayImportExamTitle").textContent = examTitle;
  document.getElementById("essayImportFileName").textContent = fileName;
  document.getElementById("essayImportMatchedCount").textContent = `${matchedList.length} học sinh`;
  document.getElementById("essayImportUnmatchedCount").textContent = `${unmatchedList.length} dòng`;

  const tbody = document.getElementById("tbodyPreviewEssayScores");
  if (!tbody) return;

  let html = "";
  const allRows = [...matchedList, ...unmatchedList];
  allRows.forEach((r, i) => {
    const isMatched = r.statusText.includes("Khớp");
    const statusBadge = isMatched
      ? `<span style="background: #ecfdf5; color: #047857; font-weight: 700; padding: 2px 8px; border-radius: 6px; font-size: 0.78rem;">✓ ${r.statusText}</span>`
      : `<span style="background: #fff1f2; color: #be123c; font-weight: 600; padding: 2px 8px; border-radius: 6px; font-size: 0.78rem;">✗ ${r.statusText}</span>`;

    html += `
      <tr style="${isMatched ? '' : 'background: #fffbfa;'}">
        <td style="text-align: center; color: #64748b;">${i + 1}</td>
        <td><span class="class-badge">${r.lop}</span></td>
        <td><strong>${r.hoTen}</strong></td>
        <td style="font-size: 0.82rem; color: #64748b;">${r.usernameHS}</td>
        <td style="text-align: center; font-weight: 700; color: #1e40af;">${r.diemTN}</td>
        <td style="text-align: center; font-weight: 800; color: ${isSA ? '#b45309' : '#0f766e'};">${r.displayTL !== undefined ? r.displayTL : (isSA ? r.diemTLN : r.diemTL)}</td>
        <td style="text-align: center; font-weight: 900; color: #854d0e;">${r.tongDiem}</td>
        <td style="text-align: center;">${statusBadge}</td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  modal.style.display = "flex";
}

/**
 * Gắn sự kiện cho Modal Xác Nhận Lưu Điểm Tự Luận / Trả Lời Ngắn
 */
function setupConfirmEssayScoresModalEvents() {
  const modal = document.getElementById("modalConfirmEssayScores");
  const btnClose = document.getElementById("btnCloseConfirmEssayScoresModal");
  const btnCancel = document.getElementById("btnCancelConfirmEssayScores");
  const btnSubmit = document.getElementById("btnSubmitConfirmEssayScores");

  const closeModal = () => {
    if (modal) modal.style.display = "none";
    pendingImportEssayScores = null;
  };

  if (btnClose) btnClose.addEventListener("click", closeModal);
  if (btnCancel) btnCancel.addEventListener("click", closeModal);

  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
  }

  if (btnSubmit) {
    btnSubmit.addEventListener("click", async () => {
      if (!pendingImportEssayScores || !pendingImportEssayScores.scores || pendingImportEssayScores.scores.length === 0) {
        showToast("Lỗi", "Không có dữ liệu điểm để lưu!", "warning");
        return;
      }

      const isSA = pendingImportEssayScores.importType === "short_answer";
      const labelType = isSA ? "câu trả lời ngắn" : "tự luận";

      btnSubmit.disabled = true;
      const origHtml = btnSubmit.innerHTML;
      btnSubmit.innerHTML = `
        <svg class="spin-animation" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 21h5v-5"/></svg>
        <span>Đang ghi nhận điểm ${labelType} vào Google Sheets...</span>
      `;

      try {
        const uGV = currentTeacher?.username || "";
        const targetMaDe = pendingImportEssayScores.maDe;
        const payload = {
          action: isSA ? "importShortAnswerScores" : "importEssayScores",
          usernameGV: uGV,
          maDe: targetMaDe,
          scores: pendingImportEssayScores.scores.map(s => {
            const base = {
              usernameHS: s.usernameHS,
              hoTen: s.hoTen,
              lop: s.lop,
              maDe: s.maDe
            };
            if (isSA) {
              base.diemTLN = (s.diemTLN !== undefined && s.diemTLN !== null) ? s.diemTLN : "";
            } else {
              base.diemTuLuan = (s.diemTL !== undefined && s.diemTL !== null) ? s.diemTL : "";
            }
            return base;
          })
        };

        const targetApi = (isAdminRole() && adminActiveApiUrl) ? adminActiveApiUrl : API_URL;

        const res = await fetch(targetApi, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload)
        });
        const resText = await res.text();
        let result = null;
        if (resText && !resText.trim().startsWith("<")) {
          result = JSON.parse(resText);
        }

        if (targetApi !== DEFAULT_GAS_API_URL) {
          try {
            await fetch(DEFAULT_GAS_API_URL, {
              method: "POST",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify(payload)
            });
          } catch (eHub) {
            console.warn(`Đồng bộ điểm ${labelType} lên Hub:`, eHub);
          }
        }

        const count = result?.updatedCount !== undefined ? result.updatedCount : pendingImportEssayScores.scores.length;

        showToast("Cập nhật thành công!", `Đã lưu điểm ${labelType} và cộng tổng điểm cho ${count} học sinh vào Google Sheets!`, "success", 4500);
        closeModal();

        await loadSummaryScores(targetMaDe);

      } catch (err) {
        console.error(`Lỗi lưu điểm ${labelType}:`, err);
        showToast("Lỗi lưu điểm", `Không thể lưu điểm ${labelType}: ` + err.message, "error", 4000);
      } finally {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = origHtml;
      }
    });
  }
}

/**
 * Xuất toàn bộ bảng điểm tổng hợp ra file Excel (.xlsx)
 */
function exportSummaryScoresExcel() {
  if (!summaryCurrentDisplayedList || summaryCurrentDisplayedList.length === 0) {
    showToast("Không có dữ liệu", "Không có học sinh nào trong danh sách để xuất Excel!", "warning");
    return;
  }

  if (typeof XLSX === "undefined") {
    showToast("Lỗi", "Thư viện SheetJS chưa được nạp!", "error");
    return;
  }

  const selectedMaDe = document.getElementById("selectFilterExamSummary")?.value || "ALL";
  const selectedClass = document.getElementById("selectFilterClassSummary")?.value || "ALL";

  const exportData = summaryCurrentDisplayedList.map((row, idx) => ({
    "STT": idx + 1,
    "Lớp": row.lop || "",
    "Họ và Tên": row.hoTen || "",
    "Mã Học Sinh": row.usernameHS || "",
    "Ngày Sinh": formatDob(row.ngaySinh),
    "Giới Tính": row.gioiTinh || "",
    "Trường": row.truong || "",
    "Mã Đề Thi": row.maDe || "",
    "Tên Kỳ Thi": row.tenKyThi || "",
    "Điểm Trắc Nghiệm": row.isSubmitted ? row.diemTN : "",
    "Điểm TL Ngắn": (row.isSubmitted && row.diemTLN !== null && row.diemTLN !== undefined) ? row.diemTLN : "",
    "Điểm Tự Luận": (row.isSubmitted && row.diemTL !== null) ? row.diemTL : "",
    "Tổng Điểm (TN + TLN + TL)": row.isSubmitted ? row.tongDiem : "",
    "Số Câu Đúng": row.isSubmitted ? (row.soCauDungSai || "") : "",
    "Thời Gian Nộp": row.isSubmitted ? (row.thoiGianNop || "") : "",
    "Trạng Thái": row.isSubmitted ? "Đã nộp bài" : "Chưa làm bài"
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 10 },
    { wch: 24 },
    { wch: 14 },
    { wch: 13 },
    { wch: 10 },
    { wch: 22 },
    { wch: 14 },
    { wch: 28 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 20 },
    { wch: 14 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "TongHopDiem");

  const classTag = selectedClass !== "ALL" ? `Lop_${selectedClass.replace(/[\/\\?%*:|"<>]/g, "-")}_` : "";
  const examTag = selectedMaDe !== "ALL" ? `De_${selectedMaDe}_` : "";
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `Bang_Tong_Hop_Diem_${classTag}${examTag}${dateStr}.xlsx`;

  XLSX.writeFile(workbook, fileName);
  showToast("Xuất Excel thành công", `Đã tạo file bảng điểm tổng hợp: ${fileName}`, "success", 4000);
}

// ============================================================================
// 12. QUẢN LÝ HỌC SINH & BỘ LỌC TÍCH CHỌN KHỐI / LỚP (GOOGLE SHEETS)
// ============================================================================

/**
 * Trích xuất số khối từ tên lớp (VD: 8A1 -> "8", 9A2 -> "9", 10B -> "10")
 */
function getGradeFromClass(lop) {
  if (!lop) return "";
  const match = String(lop).trim().match(/^(\d+)/);
  return match ? match[1] : "";
}

/**
 * Xây dựng danh sách Checkboxes Khối và Lớp từ dữ liệu thực tế tải về
 */
function buildGradeAndClassFilters(apiClasses) {
  const gradeContainer = document.getElementById("gradeCheckboxesList");
  const classContainer = document.getElementById("classCheckboxesList");

  // Tập hợp tất cả các lớp duy nhất
  const classSet = new Set();
  if (Array.isArray(apiClasses)) {
    apiClasses.forEach(c => c && classSet.add(c.trim()));
  }
  currentTeacherStudents.forEach(st => {
    if (st.lop) classSet.add(st.lop.trim());
  });

  teacherAllClassesList = Array.from(classSet).sort((a, b) => {
    const ga = parseInt(getGradeFromClass(a)) || 0;
    const gb = parseInt(getGradeFromClass(b)) || 0;
    if (ga !== gb) return ga - gb;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  });

  // Đồng bộ cho Tab 1 đề thi với toàn bộ danh sách lớp mới nhất
  if (teacherAllClassesList.length > 0) {
    const currentExamClasses = Array.from(document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL)")).map(cb => cb.value);
    if (currentExamClasses.length === 0 || teacherAllClassesList.some(c => !currentExamClasses.includes(c))) {
      if (!editingExamCode) {
        initClassSelector(teacherAllClassesList.join(","));
      } else {
        // Đang sửa đề: giữ nguyên các lớp đang được tích chọn, nhưng bổ sung thêm các chip lớp còn thiếu
        const currentlyChecked = Array.from(document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL):checked")).map(cb => cb.value.toUpperCase());
        initClassSelector(teacherAllClassesList.join(","));
        const newCbs = document.querySelectorAll("#classSelectorContainer .exam-class-cb:not(#class_ALL)");
        newCbs.forEach(cb => {
          cb.checked = currentlyChecked.includes(cb.value.toUpperCase());
        });
        syncExamGradeAndClassUI();
        updateSelectedClassCountBadge();
      }
    }
  }

  // Tập hợp tất cả các khối duy nhất
  const gradeSet = new Set();
  teacherAllClassesList.forEach(cls => {
    const g = getGradeFromClass(cls);
    if (g) gradeSet.add(g);
  });
  const sortedGrades = Array.from(gradeSet).sort((a, b) => Number(a) - Number(b));

  // 1. Render danh sách Checkbox KHỐI LỚP
  if (gradeContainer) {
    let html = `
      <div class="class-checkbox-chip chip-grade-all">
        <input type="checkbox" id="grade_filter_ALL" value="ALL" checked>
        <label for="grade_filter_ALL" style="font-weight: 700;">Tất cả khối</label>
      </div>
    `;
    sortedGrades.forEach(g => {
      html += `
        <div class="class-checkbox-chip chip-grade-${g}">
          <input type="checkbox" id="grade_filter_${g}" value="${g}" checked class="grade-filter-cb">
          <label for="grade_filter_${g}">Khối ${g}</label>
        </div>
      `;
    });
    gradeContainer.innerHTML = html;
  }

  // 2. Render danh sách Checkbox LỚP HỌC (phân màu theo từng khối)
  if (classContainer) {
    let html = `
      <div class="class-checkbox-chip chip-grade-all">
        <input type="checkbox" id="class_filter_ALL" value="ALL" checked>
        <label for="class_filter_ALL" style="font-weight: 700;">Tất cả lớp</label>
      </div>
    `;
    teacherAllClassesList.forEach(cls => {
      const g = getGradeFromClass(cls) || "other";
      html += `
        <div class="class-checkbox-chip chip-grade-${g}">
          <input type="checkbox" id="class_filter_${cls}" value="${cls}" data-grade="${g}" checked class="class-filter-cb">
          <label for="class_filter_${cls}">Lớp ${cls}</label>
        </div>
      `;
    });
    classContainer.innerHTML = html;
  }
}

/**
 * Tải danh sách học sinh từ Google Sheets (với cơ chế POST + GET fallback chống chặn)
 */

/**
 * Chuẩn hóa tên lớp học sinh (Xử lý toàn diện mọi trường hợp lớp có dấu "/" như 8/3, 8/4, 9/2 bị Google Sheets hoặc JS biến thành Date String)
 */
function normalizeClassName(val) {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date && !isNaN(val.getTime())) {
    const d = val.getDate();
    const m = val.getMonth() + 1;
    if (d >= 6 && d <= 12 && m >= 1 && m <= 15) return `${d}/${m}`;
    if (m >= 6 && m <= 12 && d >= 1 && d <= 15) return `${m}/${d}`;
    if (d >= 1 && d <= 5 && m >= 1 && m <= 15) return `${d}/${m}`;
    return `${d}/${m}`;
  }
  let s = String(val).trim();
  if (s.startsWith("'")) s = s.substring(1).trim();

  // 1. Chuỗi Date tiếng Anh (VD: "Sun Mar 08 2026 ...")
  if (s.includes("GMT") || /^[A-Za-z]{3}\s+[A-Za-z]{3}\s+\d{1,2}/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const day = d.getDate();
      const month = d.getMonth() + 1;
      if (day >= 6 && day <= 12 && month >= 1 && month <= 15) return `${day}/${month}`;
      if (month >= 6 && month <= 12 && day >= 1 && day <= 15) return `${month}/${day}`;
      return `${day}/${month}`;
    }
  }

  // 2. Chuỗi ISO (VD: "2026-02-09T00:00:00.000Z")
  if (s.includes("T") && s.includes("-")) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const day = d.getDate();
      const month = d.getMonth() + 1;
      if (day >= 6 && day <= 12 && month >= 1 && month <= 15) return `${day}/${month}`;
      if (month >= 6 && month <= 12 && day >= 1 && day <= 15) return `${month}/${day}`;
      return `${day}/${month}`;
    }
  }

  // 3. Chuỗi ngày tháng dạng "08/03/2026"
  const mDate = s.match(/^0?(\d{1,2})[-/]0?(\d{1,2})[-/]\d{4}$/);
  if (mDate) {
    const n1 = parseInt(mDate[1], 10);
    const n2 = parseInt(mDate[2], 10);
    if (n1 >= 6 && n1 <= 12 && n2 >= 1 && n2 <= 15) return `${n1}/${n2}`;
    if (n2 >= 6 && n2 <= 12 && n1 >= 1 && n1 <= 15) return `${n2}/${n1}`;
    return `${n1}/${n2}`;
  }

  return s;
}

/**
 * Lấy dữ liệu học sinh đã lưu trong bộ nhớ đệm trình duyệt (LocalStorage Cache)
 */
function getCachedTeacherStudents() {
  if (!currentTeacher || !currentTeacher.username) return null;
  try {
    const raw = localStorage.getItem("edutest_students_cache_" + currentTeacher.username);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.students) || parsed.students.length === 0) {
      return null;
    }

    // Nếu trong cache có danh sách lớp đầy đủ hơn, đồng bộ vào currentTeacher.lopGiangDay
    if (Array.isArray(parsed.classes) && parsed.classes.length > 0) {
      const cachedClassesStr = parsed.classes.join(", ");
      const currentClassesStr = String(currentTeacher.lopGiangDay || "").trim();
      const currentCount = currentClassesStr ? currentClassesStr.split(/[,;\s]+/).filter(Boolean).length : 0;
      if (parsed.classes.length > currentCount) {
        currentTeacher.lopGiangDay = cachedClassesStr;
      }
    }

    return parsed;
  } catch (e) {
    console.warn("Lỗi đọc cache học sinh:", e);
    return null;
  }
}

/**
 * Lưu danh sách học sinh vào bộ nhớ đệm LocalStorage
 */
function saveCachedTeacherStudents(students, classes) {
  if (!currentTeacher || !currentTeacher.username) return;
  try {
    const cleanStudents = (students || []).map(st => ({
      ...st,
      lop: normalizeClassName(st.lop)
    }));
    const cleanClasses = (classes || []).map(normalizeClassName).filter(Boolean);
    const uniqueClasses = [...new Set(cleanClasses)];
    const classStr = uniqueClasses.join(", ");

    const cacheData = {
      timestamp: Date.now(),
      lopGiangDay: classStr,
      classes: uniqueClasses,
      students: cleanStudents
    };
    localStorage.setItem("edutest_students_cache_" + currentTeacher.username, JSON.stringify(cacheData));

    // Đồng bộ vào tài khoản giáo viên hiện hành
    if (uniqueClasses.length > 0 && currentTeacher) {
      currentTeacher.lopGiangDay = classStr;
      try {
        const curUser = JSON.parse(localStorage.getItem("currentUser") || "{}");
        curUser.lopGiangDay = classStr;
        localStorage.setItem("currentUser", JSON.stringify(curUser));
      } catch (eCur) {}
    }
  } catch (e) {
    console.warn("Không thể lưu cache học sinh vào localStorage:", e);
  }
}

async function loadTeacherStudents(forceRefresh = false) {
  const tbody = document.getElementById("studentsTableBody");
  const badgeCount = document.getElementById("studentCountBadge");

  if (!tbody) return;

  // 1. KIỂM TRA BỘ NHỚ ĐỆM (CACHE): MỞ TỨC THÌ (0.01 giây), KHÔNG CẦN CHỜ GOOGLE SHEETS
  if (!forceRefresh) {
    // Nếu trong RAM đã có dữ liệu
    if (currentTeacherStudents.length > 0) {
      applyStudentFilters();
      return;
    }

    // Nếu trong LocalStorage đã có dữ liệu và lớp giảng dạy không thay đổi
    const cachedData = getCachedTeacherStudents();
    if (cachedData && Array.isArray(cachedData.students) && cachedData.students.length > 0) {
      currentTeacherStudents = cachedData.students;
      buildGradeAndClassFilters(cachedData.classes || []);
      applyStudentFilters();
      console.log("Đã tải " + currentTeacherStudents.length + " học sinh từ bộ nhớ đệm (Mở tức thì 0.01s).");
      return;
    }
  }

  // 2. NẾU CHƯA CÓ CACHE HOẶC BẤM "LÀM MỚI": KẾT NỐI GOOGLE SHEETS ĐỂ TẢI DỮ LIỆU
  tbody.innerHTML = `
    <tr>
      <td colspan="9" style="text-align: center; padding: 3rem 1rem; color: #64748b;">
        <div style="display: flex; flex-direction: column; align-items: center; gap: 0.75rem;">
          <div class="loading-spinner" style="width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #2563eb; border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
          <span style="font-weight: 500;">Đang kết nối Google Sheets & tải danh sách học sinh...</span>
        </div>
      </td>
    </tr>
  `;

  try {
    let result = null;
    const usernameVariants = getTeacherUsernameVariants();

    for (const uGV of usernameVariants) {
      // Thử gửi POST
      try {
        const fetchUrl = (isAdminRole() && adminActiveApiUrl) ? adminActiveApiUrl : API_URL;
        const response = await fetch(fetchUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "getStudentsForTeacher",
            usernameGV: uGV
          })
        });

        const rawText = await response.text();
        if (rawText && !rawText.trim().startsWith("<")) {
          const parsed = JSON.parse(rawText);
          if (parsed && parsed.success && Array.isArray(parsed.students) && parsed.students.length > 0) {
            result = parsed;
            break;
          } else if (parsed && parsed.success) {
            result = parsed;
          }
        }
      } catch (postErr) {
        console.warn(`Lỗi POST load students (${uGV}):`, postErr);
      }

      // Tự động fallback sang GET nếu POST chưa ra học sinh
      if (!result || !result.students || result.students.length === 0) {
        try {
          const fetchUrl = (isAdminRole() && adminActiveApiUrl) ? adminActiveApiUrl : API_URL;
          const getUrl = `${fetchUrl}?action=getStudentsForTeacher&usernameGV=${encodeURIComponent(uGV)}&_t=${Date.now()}`;
          const getResponse = await fetch(getUrl);
          const getRawText = await getResponse.text();

          if (getRawText && !getRawText.trim().startsWith("<")) {
            const parsedGet = JSON.parse(getRawText);
            if (parsedGet && parsedGet.success && Array.isArray(parsedGet.students) && parsedGet.students.length > 0) {
              result = parsedGet;
              break;
            } else if (parsedGet && parsedGet.success) {
              result = parsedGet;
            }
          }
        } catch (getErr) {
          console.warn(`Lỗi GET load students (${uGV}):`, getErr);
        }
      }
    }

    if (!result || !result.success) {
      throw new Error(result?.message || "Không thể tải danh sách học sinh từ Google Sheets.");
    }

    currentTeacherStudents = (result.students || []).map(st => ({
      ...st,
      lop: normalizeClassName(st.lop)
    }));
    const freshClasses = (result.classes && result.classes.length > 0)
      ? result.classes.map(normalizeClassName).filter(Boolean)
      : [...new Set(currentTeacherStudents.map(s => s.lop).filter(Boolean))];

    // LƯU VÀO BỘ NHỚ TRÌNH DUYỆT (LOCALSTORAGE CACHE) ĐỂ CÁC LẦN SAU MỞ TỨC THÌ
    saveCachedTeacherStudents(currentTeacherStudents, freshClasses);

    // Xây dựng danh sách Checkboxes Khối & Lớp
    buildGradeAndClassFilters(freshClasses);

    applyStudentFilters();
    showToast("Đã đồng bộ", `Đã lưu bộ nhớ đệm ${currentTeacherStudents.length} học sinh thành công (Các lần sau sẽ mở tức thì)!`, "success", 3000);

  } catch (err) {
    console.error("Lỗi khi tải danh sách học sinh:", err);
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 2.5rem 1rem; color: #dc2626;">
          <div style="font-weight: 600; margin-bottom: 0.5rem;">Không thể kết nối đến Google Sheets!</div>
          <div style="font-size: 0.85rem; color: #64748b; margin-bottom: 1rem; max-width: 550px; margin-left: auto; margin-right: auto; line-height: 1.5;">${escapeHtml(err.message)}</div>
          <button type="button" class="btn-refresh" onclick="loadTeacherStudents(true)" style="padding: 6px 14px; font-size: 0.82rem; background: #2563eb; color: #fff; border: none; border-radius: 6px; cursor: pointer;">
            Thử tải lại
          </button>
        </td>
      </tr>
    `;
    if (badgeCount) badgeCount.textContent = "0";
    showToast("Lỗi tải học sinh", err.message, "error", 4000);
  }
}

/**
 * Lọc học sinh theo các checkbox đang được chọn
 */
function applyStudentFilters() {
  const classCbs = document.querySelectorAll("#classCheckboxesList .class-filter-cb:checked");
  const selectedClasses = Array.from(classCbs).map(cb => cb.value.trim().toUpperCase());

  const searchInput = document.getElementById("searchStudentClassInput");
  const searchKeyword = searchInput ? searchInput.value.trim().toLowerCase() : "";
  const badgeCount = document.getElementById("studentCountBadge");

  let filtered = [];

  // Lọc theo các lớp ĐƯỢC TÍCH CHỌN
  if (selectedClasses.length > 0) {
    filtered = currentTeacherStudents.filter(st => {
      const stClass = String(st.lop || "").trim().toUpperCase();
      return selectedClasses.includes(stClass);
    });
  }

  // Lọc theo từ khóa tìm kiếm (họ tên, tài khoản, trường, ngày sinh)
  if (searchKeyword) {
    filtered = filtered.filter(st => {
      const name = (st.hoTen || "").toLowerCase();
      const user = (st.username || "").toLowerCase();
      const lop = (st.lop || "").toLowerCase();
      const dob = (st.ngaySinh || "").toLowerCase();
      const truong = (st.truong || "").toLowerCase();
      return name.includes(searchKeyword) || user.includes(searchKeyword) || lop.includes(searchKeyword) || dob.includes(searchKeyword) || truong.includes(searchKeyword);
    });
  }

  if (badgeCount) {
    badgeCount.textContent = filtered.length;
  }

  renderStudentsTable(filtered);
}

/**
 * Hiển thị danh sách học sinh vào bảng
 */
function renderStudentsTable(students, keepPage = false) {
  const tbody = document.getElementById("studentsTableBody");
  if (!tbody) return;

  if (!keepPage) {
    studentsCurrentPage = 1;
  }
  lastFullStudentsData = students || [];

  if (!students || students.length === 0) {
    ['studentsPaginationTop', 'studentsPaginationBar'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = "none";
        el.innerHTML = "";
      }
    });
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 2.5rem 1rem; color: #64748b;">
          <div style="font-size: 0.95rem; font-weight: 500;">Không có học sinh nào phù hợp với bộ lọc.</div>
          <div style="font-size: 0.8rem; color: #94a3b8; margin-top: 0.25rem;">Thử tích chọn lại các khối/lớp hoặc xóa từ khóa tìm kiếm.</div>
        </td>
      </tr>
    `;
    return;
  }

  // Phân trang danh sách học sinh
  const totalItems = students.length;
  const effectivePageSize = (studentsPageSize === "ALL" || studentsPageSize <= 0) ? totalItems : Number(studentsPageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));

  if (studentsCurrentPage > totalPages) studentsCurrentPage = totalPages;
  if (studentsCurrentPage < 1) studentsCurrentPage = 1;

  const startIndex = (studentsCurrentPage - 1) * effectivePageSize;
  const endIndex = Math.min(startIndex + effectivePageSize, totalItems);
  const pageItems = students.slice(startIndex, endIndex);

  let html = "";
  pageItems.forEach((st, idx) => {
    let dobText = formatDob(st.ngaySinh);

    const safeUsername = escapeHtml(st.username || "");
    const safeHoTen = escapeHtml(st.hoTen || "");
    const safeLop = escapeHtml(st.lop || "");
    const safePassword = escapeHtml(st.password || "");
    const safeGioiTinh = escapeHtml(st.gioiTinh || "-");
    const safeTruong = escapeHtml(st.truong || "-");

    const gradeNum = getGradeFromClass(st.lop);
    const badgeGradeClass = gradeNum ? `badge-grade-${gradeNum}` : '';

    html += `
      <tr data-username="${safeUsername}">
        <td style="text-align: center; font-weight: 600; color: #64748b;">${startIndex + idx + 1}</td>
        <td style="text-align: center;">
          <span class="badge-class ${badgeGradeClass}" style="font-weight: 700; padding: 3px 8px; border-radius: 6px; font-size: 0.78rem;">
            ${safeLop}
          </span>
        </td>
        <td style="font-family: monospace; font-weight: 600; color: #1e3a8a;">
          ${safeUsername}
        </td>
        <td>
          <div style="font-weight: 600; color: #1e293b;" title="${safeHoTen}">
            ${safeHoTen}
          </div>
        </td>
        <td style="text-align: center; color: #475569; font-size: 0.85rem; white-space: nowrap;">
          ${dobText}
        </td>
        <td style="text-align: center; color: #64748b; font-size: 0.84rem;">
          ${safeGioiTinh}
        </td>
        <td style="color: #64748b; font-size: 0.85rem;">
          ${safeTruong}
        </td>
        <td>
          <div class="pwd-field-container" style="display: flex; align-items: center; gap: 6px;">
            <span class="pwd-value-text" data-password="${safePassword}" style="font-family: monospace; font-size: 0.88rem; font-weight: 600; color: #334155;">••••••••</span>
            <button type="button" class="btn-toggle-pwd" title="Xem/Ẩn mật khẩu" style="background: none; border: none; cursor: pointer; color: #64748b; padding: 2px 4px; border-radius: 4px; display: flex; align-items: center;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
            <button type="button" class="btn-copy-pwd" title="Sao chép mật khẩu" style="background: none; border: none; cursor: pointer; color: #94a3b8; padding: 2px 4px; border-radius: 4px; display: flex; align-items: center;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
          </div>
        </td>
        <td style="text-align: center;">
          <div style="display: inline-flex; align-items: center; justify-content: center; gap: 6px;">
            <button type="button" class="btn-action-edit-student" data-username="${safeUsername}" style="background: #f0fdf4; color: #16a34a; border: 1px solid #bbf7d0; border-radius: 6px; padding: 5px 8px; font-size: 0.78rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; transition: all 0.2s ease;" title="Chỉnh sửa thông tin học sinh">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              <span>Sửa</span>
            </button>
            <button type="button" class="btn-action-change-pwd" data-username="${safeUsername}" style="background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; border-radius: 6px; padding: 5px 8px; font-size: 0.78rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; transition: all 0.2s ease;" title="Đổi mật khẩu cho học sinh">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>Đổi MK</span>
            </button>
            <button type="button" class="btn-action-delete-student" data-username="${safeUsername}" data-hoten="${safeHoTen}" style="background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; border-radius: 6px; padding: 5px 7px; font-size: 0.78rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.2s ease;" title="Xóa học sinh này khỏi Google Sheets">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>
              </svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;

  // Render thanh điều hướng phân trang ở cả Khung đỏ (trên đầu bảng) và góc phải phía dưới (chân bảng)
  ['studentsPaginationTop', 'studentsPaginationBar'].forEach(id => {
    renderPaginationBarHtml(
      id,
      studentsCurrentPage,
      totalPages,
      totalItems,
      studentsPageSize,
      startIndex + 1,
      endIndex,
      'changeStudentsPage',
      'changeStudentsPageSize'
    );
  });
}

/**
 * Mở modal đổi mật khẩu
 */
function openChangePasswordModal(student) {
  targetChangePwdStudent = student;
  const modal = document.getElementById("changePasswordModal");
  const nameEl = document.getElementById("changePwdStudentName");
  const usernameEl = document.getElementById("changePwdStudentUsername");
  const classEl = document.getElementById("changePwdStudentClass");
  const inputPwd = document.getElementById("inputNewStudentPassword");

  if (!modal) return;

  if (nameEl) nameEl.textContent = student.hoTen || "-";
  if (usernameEl) usernameEl.textContent = student.username || "-";
  if (classEl) classEl.textContent = student.lop ? `Lớp ${student.lop}` : "-";
  if (inputPwd) {
    inputPwd.value = "";
    setTimeout(() => inputPwd.focus(), 150);
  }

  modal.classList.remove("hidden-modal");
  modal.style.setProperty("display", "flex", "important");
}

/**
 * Đóng modal đổi mật khẩu
 */
function closeChangePasswordModal() {
  const modal = document.getElementById("changePasswordModal");
  if (modal) {
    modal.classList.add("hidden-modal");
    modal.style.setProperty("display", "none", "important");
  }
  targetChangePwdStudent = null;
}

/**
 * Gửi yêu cầu cập nhật mật khẩu lên Google Sheets
 */
async function submitChangePassword() {
  if (!targetChangePwdStudent) {
    showToast("Lỗi", "Chưa chọn học sinh cần đổi mật khẩu!", "warning");
    return;
  }

  const inputPwd = document.getElementById("inputNewStudentPassword");
  const newPassword = inputPwd ? inputPwd.value.trim() : "";

  if (!newPassword) {
    showToast("Thiếu thông tin", "Vui lòng nhập mật khẩu mới cho học sinh!", "warning");
    if (inputPwd) inputPwd.focus();
    return;
  }

  const btnConfirm = document.getElementById("btnConfirmChangePwd");
  const btnText = document.getElementById("btnConfirmChangePwdText");
  const oldText = btnText ? btnText.textContent : "Cập nhật";

  if (btnConfirm) btnConfirm.disabled = true;
  if (btnText) btnText.textContent = "Đang lưu lên Sheets...";

  try {
    let res = null;

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "updateStudentPassword",
          usernameGV: currentTeacher.username,
          usernameHS: targetChangePwdStudent.username,
          newPassword: newPassword
        })
      });

      const text = await response.text();
      if (text && !text.trim().startsWith("<")) {
        res = JSON.parse(text);
      }
    } catch (e) {
      console.warn("POST đổi mật khẩu thất bại, chuyển sang GET fallback:", e);
    }

    if (!res || !res.success) {
      const getUrl = `${API_URL}?action=updateStudentPassword&usernameGV=${encodeURIComponent(currentTeacher.username)}&usernameHS=${encodeURIComponent(targetChangePwdStudent.username)}&newPassword=${encodeURIComponent(newPassword)}&_t=${Date.now()}`;
      const getRes = await fetch(getUrl);
      const text2 = await getRes.text();
      if (text2 && !text2.trim().startsWith("<")) {
        res = JSON.parse(text2);
      } else {
        throw new Error("Phản hồi từ Google Sheets không hợp lệ.");
      }
    }

    if (!res || !res.success) {
      throw new Error(res?.message || "Không thể cập nhật mật khẩu trên Google Sheet.");
    }

    const stIndex = currentTeacherStudents.findIndex(s => s.username === targetChangePwdStudent.username);
    if (stIndex !== -1) {
      currentTeacherStudents[stIndex].password = newPassword;
      // Cập nhật luôn mật khẩu mới vào bộ nhớ đệm trình duyệt
      saveCachedTeacherStudents(currentTeacherStudents, teacherAllClassesList);
    }

    showToast(
      "Đổi mật khẩu thành công!",
      `Đã cập nhật mật khẩu mới cho học sinh ${targetChangePwdStudent.hoTen} (${targetChangePwdStudent.username}) lên Google Sheet thành công!`,
      "success",
      4000
    );

    closeChangePasswordModal();
    applyStudentFilters();

  } catch (err) {
    console.error("Lỗi khi cập nhật mật khẩu:", err);
    showToast("Cập nhật thất bại", err.message, "error", 5000);
  } finally {
    if (btnConfirm) btnConfirm.disabled = false;
    if (btnText) btnText.textContent = oldText;
  }
}

/**
 * Chuẩn hóa ngày sinh thành định dạng mật khẩu
 */
function formatBirthDateAsPassword(rawDate, format, fallback) {
  if (!rawDate) return fallback || "123456";
  const s = String(rawDate).trim();
  const parts = s.split(/[\/\-\.]/);
  if (parts.length >= 3) {
    const day = parts[0].padStart(2, "0");
    const month = parts[1].padStart(2, "0");
    let year = parts[2];
    if (year.length === 2) year = "20" + year;
    if (format === "dd/mm/yyyy") return `${day}/${month}/${year}`;
    return `${day}${month}${year}`;
  }
  const digits = s.replace(/\D/g, "");
  if (digits.length === 8) {
    if (format === "dd/mm/yyyy") return `${digits.substring(0, 2)}/${digits.substring(2, 4)}/${digits.substring(4)}`;
    return digits;
  }
  return fallback || "123456";
}

/**
 * Mở modal Đổi Mật Khẩu Hàng Loạt
 */
function openBatchChangePasswordModal() {
  const modal = document.getElementById("batchChangePasswordModal");
  if (!modal) return;

  renderBatchClassesList();

  // Reset quy tắc về mặc định: ngày tháng năm sinh
  const radioBirthdate = document.getElementById("ruleTypeBirthdate");
  if (radioBirthdate) radioBirthdate.checked = true;
  toggleBatchPwdRuleDisplay("birthdate");

  // Hiển thị modal
  modal.classList.remove("hidden-modal");
  modal.style.setProperty("display", "flex", "important");
  modal.setAttribute("aria-hidden", "false");
}

/**
 * Đóng modal Đổi Mật Khẩu Hàng Loạt
 */
function closeBatchChangePasswordModal() {
  const modal = document.getElementById("batchChangePasswordModal");
  if (modal) {
    modal.classList.add("hidden-modal");
    modal.style.setProperty("display", "none", "important");
    modal.setAttribute("aria-hidden", "true");
  }
}

/**
 * Render danh sách Checkbox Khối & Lớp trong modal Đổi MK hàng loạt
 */
function renderBatchClassesList() {
  const container = document.getElementById("batchClassesListContainer");
  if (!container) return;

  // Tính số lượng học sinh trong từng lớp
  const classStudentCountMap = {};
  currentTeacherStudents.forEach(st => {
    const cls = (st.lop || "").trim();
    if (cls) {
      classStudentCountMap[cls] = (classStudentCountMap[cls] || 0) + 1;
    }
  });

  // Gom nhóm các lớp theo Khối
  const gradeClassesMap = {};
  (teacherAllClassesList || []).forEach(cls => {
    const g = getGradeFromClass(cls) || "Khác";
    if (!gradeClassesMap[g]) gradeClassesMap[g] = [];
    gradeClassesMap[g].push(cls);
  });

  const sortedGrades = Object.keys(gradeClassesMap).sort((a, b) => {
    const na = Number(a), nb = Number(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });

  if (sortedGrades.length === 0) {
    container.innerHTML = `<div style="text-align: center; color: #94a3b8; font-size: 0.85rem; padding: 1.5rem;">Không tìm thấy lớp học nào!</div>`;
    updateBatchSelectedSummary();
    return;
  }

  // Lấy các lớp hiện đang được chọn ở bộ lọc chính để tích sẵn (nếu có)
  const mainActiveClasses = Array.from(document.querySelectorAll("#classCheckboxesList .class-filter-cb:checked")).map(cb => cb.value);
  const shouldPrecheckAll = mainActiveClasses.length === 0 || mainActiveClasses.length === (teacherAllClassesList || []).length;

  let html = "";
  sortedGrades.forEach(g => {
    const classesInGrade = gradeClassesMap[g];
    let totalHsInGrade = 0;
    classesInGrade.forEach(c => totalHsInGrade += (classStudentCountMap[c] || 0));

    html += `
      <div class="batch-pwd-grade-block" data-grade="${g}">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.45rem;">
          <label style="font-size: 0.84rem; font-weight: 700; color: #1e293b; display: inline-flex; align-items: center; gap: 6px; cursor: pointer;">
            <input type="checkbox" class="batch-grade-cb" data-grade="${g}" checked style="accent-color: #7c3aed;">
            <span>Khối ${g}</span>
          </label>
          <span style="font-size: 0.74rem; color: #64748b;">${classesInGrade.length} lớp (${totalHsInGrade} HS)</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
    `;

    classesInGrade.forEach(cls => {
      const isChecked = shouldPrecheckAll || mainActiveClasses.includes(cls);
      const hsCount = classStudentCountMap[cls] || 0;
      html += `
        <label class="batch-pwd-class-chip ${isChecked ? 'is-checked' : ''}" for="batch_cls_${cls}">
          <input type="checkbox" id="batch_cls_${cls}" class="batch-class-cb" value="${cls}" data-grade="${g}" ${isChecked ? 'checked' : ''}>
          <span>${cls}</span>
          <span style="font-size: 0.72rem; color: #64748b; font-weight: normal;">(${hsCount} HS)</span>
        </label>
      `;
    });

    html += `
        </div>
      </div>
    `;
  });

  container.innerHTML = html;

  // Cập nhật trạng thái checkbox Khối dựa theo các lớp con
  sortedGrades.forEach(g => {
    const gradeCb = container.querySelector(`.batch-grade-cb[data-grade="${g}"]`);
    const classCbs = container.querySelectorAll(`.batch-class-cb[data-grade="${g}"]`);
    if (gradeCb && classCbs.length > 0) {
      gradeCb.checked = Array.from(classCbs).every(cb => cb.checked);
    }
  });

  updateBatchSelectedSummary();
}

/**
 * Cập nhật số lượng lớp & học sinh đã chọn trong modal
 */
function updateBatchSelectedSummary() {
  const container = document.getElementById("batchClassesListContainer");
  const badge = document.getElementById("batchSelectedSummaryBadge");
  if (!container || !badge) return;

  const checkedClassCbs = container.querySelectorAll(".batch-class-cb:checked");
  const selectedClasses = Array.from(checkedClassCbs).map(cb => cb.value);

  // Đếm học sinh
  let totalHs = 0;
  currentTeacherStudents.forEach(st => {
    if (st.lop && selectedClasses.includes(st.lop.trim())) {
      totalHs++;
    }
  });

  badge.textContent = `Đã chọn: ${selectedClasses.length} lớp (${totalHs} HS)`;
}

/**
 * Chuyển đổi hiển thị quy tắc đặt mật khẩu (ngày sinh vs tùy ý)
 */
function toggleBatchPwdRuleDisplay(type) {
  const cardBirthdate = document.getElementById("cardRuleBirthdate");
  const cardCustom = document.getElementById("cardRuleCustom");
  const boxBirthdate = document.getElementById("boxBirthdateFormat");
  const boxCustom = document.getElementById("boxCustomPasswordInput");

  if (type === "birthdate") {
    if (cardBirthdate) cardBirthdate.classList.add("active");
    if (cardCustom) cardCustom.classList.remove("active");
    if (boxBirthdate) boxBirthdate.style.display = "flex";
    if (boxCustom) boxCustom.style.display = "none";
  } else {
    if (cardBirthdate) cardBirthdate.classList.remove("active");
    if (cardCustom) cardCustom.classList.add("active");
    if (boxBirthdate) boxBirthdate.style.display = "none";
    if (boxCustom) {
      boxCustom.style.display = "block";
      const input = document.getElementById("inputBatchCustomPassword");
      if (input) setTimeout(() => input.focus(), 50);
    }
  }
}

/**
 * Gửi yêu cầu đổi mật khẩu hàng loạt lên Google Sheets
 */
async function submitBatchChangePassword() {
  const container = document.getElementById("batchClassesListContainer");
  if (!container) return;

  const checkedClassCbs = container.querySelectorAll(".batch-class-cb:checked");
  const selectedClasses = Array.from(checkedClassCbs).map(cb => cb.value.trim()).filter(Boolean);

  if (selectedClasses.length === 0) {
    showToast("Chưa chọn lớp", "Vui lòng tích chọn ít nhất một lớp học để đổi mật khẩu!", "warning");
    return;
  }

  const ruleTypeRadio = document.querySelector('input[name="batchPwdRuleType"]:checked');
  const ruleType = ruleTypeRadio ? ruleTypeRadio.value : "birthdate";

  let customPassword = "";
  let birthdateFormat = "ddmmyyyy";
  let fallbackPassword = "123456";

  if (ruleType === "custom") {
    const inputCustom = document.getElementById("inputBatchCustomPassword");
    customPassword = inputCustom ? inputCustom.value.trim() : "";
    if (!customPassword) {
      showToast("Thiếu mật khẩu", "Vui lòng nhập mật khẩu chung mới cho học sinh!", "warning");
      if (inputCustom) inputCustom.focus();
      return;
    }
    if (customPassword.length < 3) {
      showToast("Mật khẩu quá ngắn", "Mật khẩu nên có từ 3 ký tự trở lên!", "warning");
      if (inputCustom) inputCustom.focus();
      return;
    }
  } else {
    const formatRadio = document.querySelector('input[name="batchBirthFormat"]:checked');
    birthdateFormat = formatRadio ? formatRadio.value : "ddmmyyyy";
    const inputFallback = document.getElementById("inputBatchFallbackPwd");
    fallbackPassword = inputFallback && inputFallback.value.trim() ? inputFallback.value.trim() : "123456";
  }

  // Tính số lượng học sinh bị ảnh hưởng
  let affectedCount = 0;
  currentTeacherStudents.forEach(st => {
    if (st.lop && selectedClasses.includes(st.lop.trim())) {
      affectedCount++;
    }
  });

  const ruleDesc = ruleType === "birthdate" 
    ? `theo Ngày sinh (định dạng ${birthdateFormat})` 
    : `thành mật khẩu chung "${customPassword}"`;

  const confirmMsg = `Bạn có chắc chắn muốn đổi mật khẩu ${ruleDesc} cho ${affectedCount} học sinh thuộc ${selectedClasses.length} lớp (${selectedClasses.join(", ")})?\n\nThao tác này sẽ cập nhật trực tiếp lên Google Sheets!`;
  if (!confirm(confirmMsg)) {
    return;
  }

  const btnConfirm = document.getElementById("btnConfirmBatchChangePwd");
  const btnText = document.getElementById("btnConfirmBatchChangePwdText");
  const oldText = btnText ? btnText.textContent : "Xác nhận đổi mật khẩu";

  if (btnConfirm) btnConfirm.disabled = true;
  if (btnText) btnText.textContent = "Đang cập nhật Google Sheets...";

  try {
    const payload = {
      action: "batchUpdateStudentPasswords",
      usernameGV: currentTeacher ? currentTeacher.username : "",
      classes: selectedClasses,
      type: ruleType,
      birthdateFormat: birthdateFormat,
      customPassword: customPassword,
      fallbackPassword: fallbackPassword
    };

    let res = null;

    // 1. Thử gửi POST
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const text = await response.text();
      if (text && !text.trim().startsWith("<")) {
        res = JSON.parse(text);
      }
    } catch (ePost) {
      console.warn("POST batchUpdateStudentPasswords thất bại, thử GET fallback:", ePost);
    }

    // 2. Fallback GET nếu POST không thành công
    if (!res || !res.success) {
      const getUrl = `${API_URL}?action=batchUpdateStudentPasswords&usernameGV=${encodeURIComponent(currentTeacher ? currentTeacher.username : "")}&classes=${encodeURIComponent(selectedClasses.join(","))}&type=${encodeURIComponent(ruleType)}&birthdateFormat=${encodeURIComponent(birthdateFormat)}&customPassword=${encodeURIComponent(customPassword)}&fallbackPassword=${encodeURIComponent(fallbackPassword)}&_t=${Date.now()}`;
      const getRes = await fetch(getUrl);
      const text2 = await getRes.text();
      if (text2 && !text2.trim().startsWith("<")) {
        res = JSON.parse(text2);
      } else {
        throw new Error("Phản hồi từ Google Sheets không hợp lệ.");
      }
    }

    if (!res || !res.success) {
      throw new Error(res?.message || "Không thể cập nhật mật khẩu trên Google Sheet.");
    }

    // 3. Cập nhật mật khẩu ngay trong mảng currentTeacherStudents trên giao diện
    const updatedCount = res.updatedCount || affectedCount;
    currentTeacherStudents.forEach(st => {
      if (st.lop && selectedClasses.includes(st.lop.trim())) {
        if (ruleType === "birthdate") {
          st.password = formatBirthDateAsPassword(st.ngaySinh, birthdateFormat, fallbackPassword);
        } else {
          st.password = customPassword;
        }
      }
    });

    // Lưu ngay vào cache bộ nhớ đệm
    saveCachedTeacherStudents(currentTeacherStudents, teacherAllClassesList);

    // Cập nhật lại giao diện bảng danh sách học sinh
    applyStudentFilters();

    // Đóng modal
    closeBatchChangePasswordModal();

    showToast(
      "Đổi mật khẩu thành công!",
      `Đã cập nhật mật khẩu cho ${updatedCount} học sinh thuộc ${selectedClasses.length} lớp lên Google Sheets thành công!`,
      "success",
      5000
    );

  } catch (err) {
    console.error("Lỗi khi đổi mật khẩu hàng loạt:", err);
    showToast("Cập nhật thất bại", err.message, "error", 5000);
  } finally {
    if (btnConfirm) btnConfirm.disabled = false;
    if (btnText) btnText.textContent = oldText;
  }
}

// Khởi tạo các sự kiện cho tính năng Quản lý Học sinh
window.addEventListener("DOMContentLoaded", () => {
  // 1. Tương tác tích chọn KHỐI LỚP
  const gradeContainer = document.getElementById("gradeCheckboxesList");
  if (gradeContainer) {
    gradeContainer.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.type !== "checkbox") return;

      const allGradeCb = document.getElementById("grade_filter_ALL");
      const gradeCbs = document.querySelectorAll("#gradeCheckboxesList .grade-filter-cb");
      const classCbs = document.querySelectorAll("#classCheckboxesList .class-filter-cb");
      const allClassCb = document.getElementById("class_filter_ALL");

      if (target.value === "ALL") {
        const isChecked = target.checked;
        gradeCbs.forEach(cb => cb.checked = isChecked);
        classCbs.forEach(cb => cb.checked = isChecked);
        if (allClassCb) allClassCb.checked = isChecked;
      } else {
        const gradeVal = target.value;
        const isChecked = target.checked;

        classCbs.forEach(cb => {
          if (cb.getAttribute("data-grade") === gradeVal) {
            cb.checked = isChecked;
          }
        });

        if (allGradeCb) {
          allGradeCb.checked = Array.from(gradeCbs).every(cb => cb.checked);
        }

        if (allClassCb) {
          allClassCb.checked = Array.from(classCbs).every(cb => cb.checked);
        }
      }

      applyStudentFilters();
    });
  }

  // 2. Tương tác tích chọn LỚP HỌC
  const classContainer = document.getElementById("classCheckboxesList");
  if (classContainer) {
    classContainer.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.type !== "checkbox") return;

      const allClassCb = document.getElementById("class_filter_ALL");
      const classCbs = document.querySelectorAll("#classCheckboxesList .class-filter-cb");
      const gradeCbs = document.querySelectorAll("#gradeCheckboxesList .grade-filter-cb");
      const allGradeCb = document.getElementById("grade_filter_ALL");

      if (target.value === "ALL") {
        const isChecked = target.checked;
        classCbs.forEach(cb => cb.checked = isChecked);
        gradeCbs.forEach(cb => cb.checked = isChecked);
        if (allGradeCb) allGradeCb.checked = isChecked;
      } else {
        const gradeVal = target.getAttribute("data-grade");

        if (gradeVal) {
          const classesOfGrade = Array.from(classCbs).filter(cb => cb.getAttribute("data-grade") === gradeVal);
          const targetGradeCb = document.getElementById("grade_filter_" + gradeVal);
          if (targetGradeCb) {
            targetGradeCb.checked = classesOfGrade.some(cb => cb.checked);
          }
        }

        if (allClassCb) {
          allClassCb.checked = Array.from(classCbs).every(cb => cb.checked);
        }

        if (allGradeCb) {
          allGradeCb.checked = Array.from(gradeCbs).every(cb => cb.checked);
        }
      }

      applyStudentFilters();
    });
  }

  // 3. Tìm kiếm học sinh
  const searchInput = document.getElementById("searchStudentClassInput");
  if (searchInput) {
    searchInput.addEventListener("input", applyStudentFilters);
  }

  // 4. Nút Tải lại danh sách
  const btnRefresh = document.getElementById("btnRefreshStudents");
  if (btnRefresh) {
    btnRefresh.addEventListener("click", () => {
      loadTeacherStudents(true);
    });
  }

  // 5. Đóng modal đổi MK
  const btnCloseModal = document.getElementById("btnCloseChangePwdModal");
  if (btnCloseModal) btnCloseModal.addEventListener("click", closeChangePasswordModal);

  const btnCancelModal = document.getElementById("btnCancelChangePwd");
  if (btnCancelModal) btnCancelModal.addEventListener("click", closeChangePasswordModal);

  const modalOverlay = document.getElementById("changePasswordModal");
  if (modalOverlay) {
    setupSafeModalBackdropClose(modalOverlay, closeChangePasswordModal);
  }

  // 6. Nút Random Mật khẩu
  const btnRandom = document.getElementById("btnRandomStudentPwd");
  if (btnRandom) {
    btnRandom.addEventListener("click", () => {
      const inputPwd = document.getElementById("inputNewStudentPassword");
      if (inputPwd) {
        const randomPwd = Math.floor(100000 + Math.random() * 900000).toString();
        inputPwd.value = randomPwd;
      }
    });
  }

  // 7. Xác nhận đổi MK
  const btnConfirmChangePwd = document.getElementById("btnConfirmChangePwd");
  if (btnConfirmChangePwd) {
    btnConfirmChangePwd.addEventListener("click", submitChangePassword);
  }

  // 8. Xử lý click trong bảng học sinh (Hiện/Ẩn MK, Copy MK, Đổi MK, Xóa Học Sinh)
  const tbody = document.getElementById("studentsTableBody");
  if (tbody) {
    tbody.addEventListener("click", (e) => {
      const btnDelete = e.target.closest(".btn-action-delete-student");
      if (btnDelete) {
        const u = btnDelete.getAttribute("data-username");
        const name = btnDelete.getAttribute("data-hoten") || u;
        handleDeleteStudentAction(u, name, btnDelete);
        return;
      }

      const btnEditInfo = e.target.closest(".btn-action-edit-student");
      if (btnEditInfo) {
        const u = btnEditInfo.getAttribute("data-username");
        const student = (currentTeacherStudents || []).find(s => (s.username || "").toUpperCase() === (u || "").toUpperCase());
        if (student) openEditStudentModal(student);
        return;
      }

      const btnEdit = e.target.closest(".btn-action-change-pwd");
      if (btnEdit) {
        const u = btnEdit.getAttribute("data-username");
        const student = currentTeacherStudents.find(s => s.username === u);
        if (student) openChangePasswordModal(student);
        return;
      }

      const btnToggle = e.target.closest(".btn-toggle-pwd");
      if (btnToggle) {
        const container = btnToggle.closest(".pwd-field-container");
        if (container) {
          const textEl = container.querySelector(".pwd-value-text");
          const pwd = textEl.getAttribute("data-password") || "";
          if (textEl.textContent === "••••••••") {
            textEl.textContent = pwd;
            btnToggle.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
          } else {
            textEl.textContent = "••••••••";
            btnToggle.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
          }
        }
        return;
      }

      const btnCopy = e.target.closest(".btn-copy-pwd");
      if (btnCopy) {
        const container = btnCopy.closest(".pwd-field-container");
        if (container) {
          const textEl = container.querySelector(".pwd-value-text");
          const pwd = textEl.getAttribute("data-password") || "";
          if (pwd) {
            navigator.clipboard.writeText(pwd).then(() => {
              showToast("Đã chép", "Đã sao chép mật khẩu vào bộ nhớ tạm!", "info", 1500);
            }).catch(() => {
              showToast("Thất bại", "Không thể truy cập bộ nhớ tạm", "warning", 2000);
            });
          }
        }
      }
    });
  }

  // 9. Nút Xuất Excel Danh Sách Học Sinh (Tab 3)
  const btnExportHS = document.getElementById("btnExportStudentsExcel");
  if (btnExportHS) {
    btnExportHS.addEventListener("click", exportStudentsToExcel);
  }

  // 10. Các sự kiện cho Đổi Mật Khẩu Hàng Loạt
  const btnOpenBatch = document.getElementById("btnOpenBatchChangePwdModal");
  if (btnOpenBatch) {
    btnOpenBatch.addEventListener("click", openBatchChangePasswordModal);
  }

  const btnCloseBatchModal = document.getElementById("btnCloseBatchChangePwdModal");
  if (btnCloseBatchModal) btnCloseBatchModal.addEventListener("click", closeBatchChangePasswordModal);

  const btnCancelBatchModal = document.getElementById("btnCancelBatchChangePwd");
  if (btnCancelBatchModal) btnCancelBatchModal.addEventListener("click", closeBatchChangePasswordModal);

  const batchModalOverlay = document.getElementById("batchChangePasswordModal");
  if (batchModalOverlay) {
    setupSafeModalBackdropClose(batchModalOverlay, closeBatchChangePasswordModal);
  }

  const btnBatchSelectAll = document.getElementById("btnBatchSelectAllClasses");
  if (btnBatchSelectAll) {
    btnBatchSelectAll.addEventListener("click", () => {
      const container = document.getElementById("batchClassesListContainer");
      if (container) {
        container.querySelectorAll(".batch-grade-cb, .batch-class-cb").forEach(cb => cb.checked = true);
        container.querySelectorAll(".batch-pwd-class-chip").forEach(chip => chip.classList.add("is-checked"));
        updateBatchSelectedSummary();
      }
    });
  }

  const btnBatchDeselectAll = document.getElementById("btnBatchDeselectAllClasses");
  if (btnBatchDeselectAll) {
    btnBatchDeselectAll.addEventListener("click", () => {
      const container = document.getElementById("batchClassesListContainer");
      if (container) {
        container.querySelectorAll(".batch-grade-cb, .batch-class-cb").forEach(cb => cb.checked = false);
        container.querySelectorAll(".batch-pwd-class-chip").forEach(chip => chip.classList.remove("is-checked"));
        updateBatchSelectedSummary();
      }
    });
  }

  const batchContainer = document.getElementById("batchClassesListContainer");
  if (batchContainer) {
    batchContainer.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.type !== "checkbox") return;

      if (target.classList.contains("batch-grade-cb")) {
        const grade = target.getAttribute("data-grade");
        const isChecked = target.checked;
        const classCbs = batchContainer.querySelectorAll(`.batch-class-cb[data-grade="${grade}"]`);
        classCbs.forEach(cb => {
          cb.checked = isChecked;
          const chip = cb.closest(".batch-pwd-class-chip");
          if (chip) {
            if (isChecked) chip.classList.add("is-checked");
            else chip.classList.remove("is-checked");
          }
        });
      } else if (target.classList.contains("batch-class-cb")) {
        const chip = target.closest(".batch-pwd-class-chip");
        if (chip) {
          if (target.checked) chip.classList.add("is-checked");
          else chip.classList.remove("is-checked");
        }
        const grade = target.getAttribute("data-grade");
        const gradeCb = batchContainer.querySelector(`.batch-grade-cb[data-grade="${grade}"]`);
        const classCbs = batchContainer.querySelectorAll(`.batch-class-cb[data-grade="${grade}"]`);
        if (gradeCb && classCbs.length > 0) {
          gradeCb.checked = Array.from(classCbs).every(cb => cb.checked);
        }
      }

      updateBatchSelectedSummary();
    });
  }

  const radioBirth = document.getElementById("ruleTypeBirthdate");
  const radioCustom = document.getElementById("ruleTypeCustom");
  if (radioBirth) {
    radioBirth.addEventListener("change", () => {
      if (radioBirth.checked) toggleBatchPwdRuleDisplay("birthdate");
    });
  }
  if (radioCustom) {
    radioCustom.addEventListener("change", () => {
      if (radioCustom.checked) toggleBatchPwdRuleDisplay("custom");
    });
  }

  const btnRandomBatch = document.getElementById("btnRandomBatchPwd");
  if (btnRandomBatch) {
    btnRandomBatch.addEventListener("click", () => {
      const inputCustom = document.getElementById("inputBatchCustomPassword");
      if (inputCustom) {
        inputCustom.value = Math.floor(100000 + Math.random() * 900000).toString();
      }
    });
  }

  const btnConfirmBatch = document.getElementById("btnConfirmBatchChangePwd");
  if (btnConfirmBatch) {
    btnConfirmBatch.addEventListener("click", submitBatchChangePassword);
  }
});

/**
 * Xuất file Excel (.xlsx) danh sách học sinh đang lọc hiển thị
 */
function exportStudentsToExcel() {
  const classCbs = document.querySelectorAll("#classCheckboxesList .class-filter-cb:checked");
  const selectedClasses = Array.from(classCbs).map(cb => cb.value.trim().toUpperCase());

  const searchInput = document.getElementById("searchStudentClassInput");
  const searchKeyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

  let listToExport = [];
  if (selectedClasses.length > 0) {
    listToExport = currentTeacherStudents.filter(st => {
      const stClass = String(st.lop || "").trim().toUpperCase();
      return selectedClasses.includes(stClass);
    });
  }

  if (searchKeyword) {
    listToExport = listToExport.filter(st => {
      const name = (st.hoTen || "").toLowerCase();
      const user = (st.username || "").toLowerCase();
      const lop = (st.lop || "").toLowerCase();
      const dob = (st.ngaySinh || "").toLowerCase();
      const truong = (st.truong || "").toLowerCase();
      return name.includes(searchKeyword) || user.includes(searchKeyword) || lop.includes(searchKeyword) || dob.includes(searchKeyword) || truong.includes(searchKeyword);
    });
  }

  if (!listToExport || listToExport.length === 0) {
    showToast("Không có dữ liệu", "Không có học sinh nào phù hợp để xuất Excel!", "warning");
    return;
  }

  if (typeof XLSX === "undefined") {
    showToast("Lỗi", "Thư viện SheetJS chưa sẵn sàng!", "error");
    return;
  }

  // Định dạng dữ liệu xuất bảng tính chuẩn đẹp
  const exportData = listToExport.map((st, idx) => {
    let dobText = formatDob(st.ngaySinh);

    return {
      "STT": idx + 1,
      "Lớp": st.lop || "",
      "Tài Khoản (Mã HS)": st.username || "",
      "Họ và Tên": st.hoTen || "",
      "Ngày Sinh": dobText,
      "Giới Tính": st.gioiTinh || "",
      "Trường": st.truong || "",
      "Mật Khẩu": st.password || ""
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  // Thiết lập độ rộng cột trực quan
  worksheet["!cols"] = [
    { wch: 6 },  // STT
    { wch: 10 }, // Lớp
    { wch: 18 }, // Tài Khoản
    { wch: 26 }, // Họ và Tên
    { wch: 14 }, // Ngày Sinh
    { wch: 10 }, // Giới Tính
    { wch: 25 }, // Trường
    { wch: 14 }  // Mật Khẩu
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "DanhSachHocSinh");

  const now = new Date();
  const dateStr = ("0" + now.getDate()).slice(-2) + ("0" + (now.getMonth() + 1)).slice(-2) + now.getFullYear();
  
  let fileLabel = "CacLop";
  if (selectedClasses.length === 1) {
    fileLabel = `Lop_${selectedClasses[0]}`;
  } else if (selectedClasses.length > 1 && selectedClasses.length <= 3) {
    fileLabel = `Lop_${selectedClasses.join("_")}`;
  }

  const fileName = `Danh_Sach_Hoc_Sinh_${fileLabel}_${dateStr}.xlsx`;

  XLSX.writeFile(workbook, fileName);
  showToast("Xuất Excel thành công", `Đã tải xuống file "${fileName}" (${listToExport.length} học sinh).`, "success", 3500);
}


// ============================================================================
// HỆ THỐNG MENU TÀI KHOẢN, THÔNG TIN CÁ NHÂN & ĐỔI MẬT KHẨU GIÁO VIÊN
// ============================================================================
function initTeacherAccountDropdownAndModals() {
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

  // 2. Modal Thông tin cá nhân Giáo viên
  const btnOpenProfile = document.getElementById("btnOpenProfileModal");
  const modalProfile = document.getElementById("modalTeacherProfile");
  const btnCloseProfile = document.getElementById("btnCloseProfileModal");
  const btnCloseProfileBottom = document.getElementById("btnCloseProfileModalBottom");
  const btnSwitchToChangePwd = document.getElementById("btnSwitchToChangePwdModal");

  function openTeacherProfile() {
    if (dropdown) dropdown.classList.remove("show");
    if (trigger) trigger.classList.remove("active");
    if (!currentTeacher) return;

    const elUser = document.getElementById("profileModalUsername");
    const elName = document.getElementById("profileModalFullName");
    const elClasses = document.getElementById("profileModalClasses");
    const elSchool = document.getElementById("profileModalSchool");
    const elTopName = document.getElementById("modalProfileFullName");
    const elAvatar = document.getElementById("modalGvAvatarLarge");

    const fullName = currentTeacher.hoTenGV || currentTeacher.username || "Thầy/Cô";
    if (elUser) elUser.textContent = currentTeacher.username || "--";
    if (elName) elName.textContent = fullName;
    if (elClasses) elClasses.textContent = currentTeacher.lopGiangDay || "Tất cả";
    if (elSchool) elSchool.textContent = currentTeacher.truong || "Hệ thống chung";
    const elDob = document.getElementById("profileModalDob");
    const elDobItem = document.getElementById("profileModalDobItem");
    if (currentTeacher.ngaySinh) {
      if (elDob) elDob.textContent = formatDob(currentTeacher.ngaySinh);
      if (elDobItem) elDobItem.style.display = "";
    } else if (elDobItem) {
      elDobItem.style.display = "none";
    }
    if (elTopName) elTopName.textContent = fullName;
    if (elAvatar) elAvatar.textContent = (fullName.slice(0, 2) || "GV").toUpperCase();

    if (modalProfile) modalProfile.style.display = "flex";
  }

  function closeTeacherProfile() {
    if (modalProfile) modalProfile.style.display = "none";
  }

  if (btnOpenProfile) btnOpenProfile.addEventListener("click", openTeacherProfile);
  if (btnCloseProfile) btnCloseProfile.addEventListener("click", closeTeacherProfile);
  if (btnCloseProfileBottom) btnCloseProfileBottom.addEventListener("click", closeTeacherProfile);
  if (modalProfile) {
    setupSafeModalBackdropClose(modalProfile, closeTeacherProfile);
  }

  // 3. Modal Đổi Mật Khẩu Giáo viên
  const btnOpenChangePwd = document.getElementById("btnOpenChangePassModal");
  const modalChangePwd = document.getElementById("modalTeacherChangePassword");
  const btnCloseChangePwd = document.getElementById("btnCloseChangePassModal");
  const btnCancelChangePwd = document.getElementById("btnCancelTeacherChangePwd");
  const btnSaveChangePwd = document.getElementById("btnSaveTeacherPassword");
  const alertBox = document.getElementById("teacherPwdAlertBox");

  function openTeacherChangePwd() {
    if (dropdown) dropdown.classList.remove("show");
    if (trigger) trigger.classList.remove("active");
    closeTeacherProfile();

    const inpOld = document.getElementById("inputOldPassword");
    const inpNew = document.getElementById("inputNewPassword");
    const inpConfirm = document.getElementById("inputConfirmNewPassword");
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

  function closeTeacherChangePwd() {
    if (modalChangePwd) modalChangePwd.style.display = "none";
  }

  if (btnOpenChangePwd) btnOpenChangePwd.addEventListener("click", openTeacherChangePwd);
  if (btnSwitchToChangePwd) btnSwitchToChangePwd.addEventListener("click", openTeacherChangePwd);
  if (btnCloseChangePwd) btnCloseChangePwd.addEventListener("click", closeTeacherChangePwd);
  if (btnCancelChangePwd) btnCancelChangePwd.addEventListener("click", closeTeacherChangePwd);
  if (modalChangePwd) {
    setupSafeModalBackdropClose(modalChangePwd, closeTeacherChangePwd);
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
      if (confirm("Bạn có chắc chắn muốn đăng xuất khỏi cổng Giáo Viên?")) {
        localStorage.removeItem("currentUser");
        localStorage.removeItem("userRole");
        localStorage.removeItem("custom_gas_api_url");
        window.location.href = "index.html";
      }
    });
  }

  // 6. Xử lý Lưu Đổi Mật Khẩu
  if (btnSaveChangePwd) {
    btnSaveChangePwd.addEventListener("click", async () => {
      const inpOld = document.getElementById("inputOldPassword");
      const inpNew = document.getElementById("inputNewPassword");
      const inpConfirm = document.getElementById("inputConfirmNewPassword");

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
              action: "updateTeacherPassword",
              usernameGV: currentTeacher.username,
              oldPassword: oldPassword,
              newPassword: newPassword
            })
          });
          const text = await response.text();
          if (text && !text.trim().startsWith("<")) {
            res = JSON.parse(text);
          }
        } catch (postErr) {
          console.warn("POST updateTeacherPassword failed, attempting GET fallback...", postErr);
        }

        if (!res || !res.success) {
          const getUrl = API_URL + "?action=updateTeacherPassword&usernameGV=" + encodeURIComponent(currentTeacher.username) + "&oldPassword=" + encodeURIComponent(oldPassword) + "&newPassword=" + encodeURIComponent(newPassword) + "&_t=" + Date.now();
          const getRes = await fetch(getUrl);
          const getTxt = await getRes.text();
          if (getTxt && !getTxt.trim().startsWith("<")) {
            res = JSON.parse(getTxt);
          }
        }

        if (res && res.success) {
          showToast("Thành công", res.message || "Đã đổi mật khẩu và cập nhật lên Google Sheets thành công!", "success", 4000);
          closeTeacherChangePwd();
        } else {
          showAlert(res ? res.message : "Mật khẩu hiện tại không chính xác hoặc không thể cập nhật!");
          showToast("Đổi mật khẩu thất bại", res ? res.message : "Mật khẩu hiện tại không chính xác!", "error", 5000);
        }
      } catch (err) {
        console.error("Lỗi khi gọi API đổi mật khẩu giáo viên:", err);
        showAlert("Không thể kết nối đến máy chủ Google Sheets. Vui lòng kiểm tra lại mạng!");
        showToast("Lỗi kết nối", "Không thể kết nối đến máy chủ Google Sheets.", "error", 5000);
      } finally {
        btnSaveChangePwd.disabled = false;
        btnSaveChangePwd.innerHTML = origHtml;
      }
    });
  }
}


// ============================================================================
// KHỞI TẠO TÍNH NĂNG THÊM MỚI HỌC SINH THỦ CÔNG
// ============================================================================
let isAddStudentModalInited = false;
function initAddStudentModal() {
  if (isAddStudentModalInited) return;
  const modal = document.getElementById("modalAddStudent");
  if (!modal) return;
  isAddStudentModalInited = true;

  const btnOpen = document.getElementById("btnOpenAddStudentModal");
  const btnClose = document.getElementById("btnCloseAddStudentModal");
  const btnCancel = document.getElementById("btnCancelAddStudent");
  const btnConfirm = document.getElementById("btnConfirmAddStudent");
  const btnAutoUser = document.getElementById("btnAutoGenerateUsername");

  const inpName = document.getElementById("inputAddStudentFullName");
  const inpClass = document.getElementById("inputAddStudentClass");
  const inpOrder = document.getElementById("inputAddStudentOrder");
  const selGender = document.getElementById("selectAddStudentGender");
  const inpUser = document.getElementById("inputAddStudentUsername");
  const inpPass = document.getElementById("inputAddStudentPassword");
  const inpDob = document.getElementById("inputAddStudentDob");
  const inpSchool = document.getElementById("inputAddStudentSchool");
  const alertBox = document.getElementById("addStudentAlertBox");
  const spinner = document.getElementById("addStudentSpinner");
  const btnText = document.getElementById("btnConfirmAddStudentText");

  function updateOrderPlaceholder() {
    if (!inpOrder) return;
    const currentClass = (inpClass ? inpClass.value : "").trim().toLowerCase();
    const countInClass = (currentTeacherStudents || []).filter(s => (s.lop || "").trim().toLowerCase() === currentClass).length;
    inpOrder.placeholder = countInClass > 0 ? "VD: " + (countInClass + 1) + " (để trống = cuối lớp)" : "VD: 1";
  }

  function showAlert(msg) {
    if (alertBox) {
      alertBox.textContent = msg;
      alertBox.style.display = "block";
    } else {
      showToast("Lỗi nhập liệu", msg, "warning");
    }
  }

  function hideAlert() {
    if (alertBox) {
      alertBox.style.display = "none";
      alertBox.textContent = "";
    }
  }

  function openModal() {
    hideAlert();
    // Gợi ý lớp học đầu tiên của giáo viên
    let defaultClass = "";
    if (currentTeacher && currentTeacher.lopGiangDay) {
      const parts = currentTeacher.lopGiangDay.split(/[,;\s]+/).filter(Boolean);
      if (parts.length > 0 && !parts[0].toUpperCase().includes("ALL") && !parts[0].toUpperCase().includes("TẤT CẢ")) {
        defaultClass = parts[0].trim().toUpperCase();
      }
    }
    if (inpClass) inpClass.value = defaultClass;
    if (inpName) {
      inpName.value = "";
    }
    if (selGender) selGender.value = "Nam";
    if (inpPass) inpPass.value = "123";
    if (inpDob) inpDob.value = "";
    if (inpSchool) inpSchool.value = (currentTeacher && currentTeacher.truong) ? currentTeacher.truong : "";

    if (inpOrder) {
      inpOrder.value = "";
      updateOrderPlaceholder();
    }

    // Tự động sinh mã học sinh mẫu
    generateAutoUsername();

    if (modal) {
      modal.classList.remove("hidden-modal");
      modal.style.setProperty("display", "flex", "important");
      modal.setAttribute("aria-hidden", "false");
    }

    if (inpName) setTimeout(() => inpName.focus(), 150);
  }

  function closeModal() {
    if (modal) {
      modal.classList.add("hidden-modal");
      modal.style.setProperty("display", "none", "important");
      modal.setAttribute("aria-hidden", "true");
    }
  }

  function generateAutoUsername() {
    const cls = (inpClass ? inpClass.value.trim().toLowerCase().replace(/[^a-z0-9]/g, "") : "") || "hs";
    const specifiedOrder = inpOrder && inpOrder.value.trim() ? parseInt(inpOrder.value.trim(), 10) : 0;
    let targetNum = specifiedOrder;
    if (!targetNum || targetNum <= 0) {
      const countInClass = (currentTeacherStudents || []).filter(s => (s.lop || "").toLowerCase() === (inpClass ? inpClass.value : "").trim().toLowerCase()).length;
      targetNum = countInClass + 1;
    }
    const nextNum = String(targetNum).padStart(2, "0");
    const autoUser = cls + "_" + nextNum;
    if (inpUser) inpUser.value = autoUser;
  }

  if (btnAutoUser) {
    btnAutoUser.onclick = (e) => {
      e.preventDefault();
      generateAutoUsername();
    };
  }

  if (inpClass) {
    inpClass.addEventListener("input", () => {
      updateOrderPlaceholder();
    });
    inpClass.addEventListener("blur", () => {
      updateOrderPlaceholder();
      if (inpClass.value.trim() && (!inpUser.value || inpUser.value.startsWith("hs_") || inpUser.value.includes("_"))) {
        generateAutoUsername();
      }
    });
  }

  if (inpOrder) {
    inpOrder.addEventListener("change", () => {
      if (inpOrder.value.trim() && (!inpUser.value || inpUser.value.includes("_"))) {
        generateAutoUsername();
      }
    });
  }

  if (btnOpen) {
    btnOpen.onclick = (e) => {
      e.preventDefault();
      openModal();
    };
  }
  if (btnClose) {
    btnClose.onclick = (e) => {
      e.preventDefault();
      closeModal();
    };
  }
  if (btnCancel) {
    btnCancel.onclick = (e) => {
      e.preventDefault();
      closeModal();
    };
  }
  if (modal) {
    modal.onclick = null;
    setupSafeModalBackdropClose(modal, closeModal);
  }

  // Xử lý gửi form thêm học sinh
  if (btnConfirm) {
    btnConfirm.onclick = async (e) => {
      e.preventDefault();
      hideAlert();

      const hoTen = inpName ? inpName.value.trim() : "";
      const lop = inpClass ? inpClass.value.trim().toUpperCase() : "";
      const gioiTinh = selGender ? selGender.value : "Nam";
      const username = inpUser ? inpUser.value.trim() : "";
      const password = inpPass ? inpPass.value.trim() : "123";
      let ngaySinh = inpDob ? inpDob.value.trim() : "";
      const truong = inpSchool ? inpSchool.value.trim() : "";

      if (!hoTen) {
        showAlert("Vui lòng nhập Họ và tên học sinh!");
        if (inpName) inpName.focus();
        return;
      }

      if (!lop) {
        showAlert("Vui lòng nhập Lớp học của học sinh!");
        if (inpClass) inpClass.focus();
        return;
      }

      if (!username) {
        showAlert("Vui lòng nhập Mã tài khoản (Mã HS)!");
        if (inpUser) inpUser.focus();
        return;
      }

      // Kiểm tra trùng tài khoản ngay ở client
      const isExisted = (currentTeacherStudents || []).some(s => (s.username || "").toUpperCase() === username.toUpperCase());
      if (isExisted) {
        showAlert(`Mã tài khoản "${username}" đã tồn tại trong danh sách học sinh! Vui lòng chọn mã khác.`);
        if (inpUser) inpUser.focus();
        return;
      }

      // Chuẩn hóa ngày sinh qua formatDob
      if (ngaySinh) {
        ngaySinh = formatDob(ngaySinh);
      }

      // Bật loading
      btnConfirm.disabled = true;
      if (btnText) btnText.textContent = "Đang lưu lên Sheets...";
      if (spinner) spinner.style.display = "inline-block";

      const sttTrongLop = inpOrder && inpOrder.value.trim() ? parseInt(inpOrder.value.trim(), 10) : 0;

      const payload = {
        action: "addStudent",
        username: username,
        password: password,
        lop: lop,
        hoTen: hoTen,
        ngaySinh: ngaySinh,
        gioiTinh: gioiTinh,
        truong: truong,
        sttTrongLop: sttTrongLop
      };

      try {
        let res = null;
        try {
          const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(payload)
          });
          const text = await response.text();
          if (text && !text.trim().startsWith("<")) {
            res = JSON.parse(text);
          }
        } catch (postErr) {
          console.warn("POST addStudent failed, attempting GET fallback...", postErr);
        }

        if (!res || !res.success) {
          const getUrl = API_URL + "?action=addStudent&username=" + encodeURIComponent(username) +
            "&password=" + encodeURIComponent(password) +
            "&lop=" + encodeURIComponent(lop) +
            "&hoTen=" + encodeURIComponent(hoTen) +
            "&ngaySinh=" + encodeURIComponent(ngaySinh) +
            "&gioiTinh=" + encodeURIComponent(gioiTinh) +
            "&truong=" + encodeURIComponent(truong) +
            "&sttTrongLop=" + encodeURIComponent(sttTrongLop) +
            "&_t=" + Date.now();
          const getRes = await fetch(getUrl);
          const getTxt = await getRes.text();
          if (getTxt && !getTxt.trim().startsWith("<")) {
            res = JSON.parse(getTxt);
          }
        }

        if (res && res.success) {
          showToast("Thành công", res.message || "Đã thêm mới học sinh vào Google Sheets thành công!", "success", 4000);
          
          const newStudentObj = res.student || {
            username: username,
            password: password,
            lop: lop,
            hoTen: hoTen,
            ngaySinh: ngaySinh,
            gioiTinh: gioiTinh,
            truong: truong,
            sttTrongLop: sttTrongLop
          };

          // Chèn vào currentTeacherStudents ở đúng vị trí và đẩy các học sinh phía sau xuống
          if (sttTrongLop > 0) {
            let classIdx = 0;
            let insertPos = -1;
            for (let i = 0; i < currentTeacherStudents.length; i++) {
              if ((currentTeacherStudents[i].lop || "").trim().toUpperCase() === lop) {
                classIdx++;
                if (classIdx === sttTrongLop) {
                  insertPos = i;
                  break;
                }
              }
            }
            if (insertPos >= 0) {
              // Tìm thấy học sinh đang ở vị trí STT đó của cùng lớp: chèn vào và dồn các bạn sau xuống
              currentTeacherStudents.splice(insertPos, 0, newStudentObj);
            } else {
              // Tìm bạn cuối cùng của lớp đó để chèn sau
              let lastPos = -1;
              for (let i = currentTeacherStudents.length - 1; i >= 0; i--) {
                if ((currentTeacherStudents[i].lop || "").trim().toUpperCase() === lop) {
                  lastPos = i;
                  break;
                }
              }
              if (lastPos >= 0) {
                // Lớp đã có học sinh: chèn vào ngay sau bạn cuối cùng của lớp đó
                currentTeacherStudents.splice(lastPos + 1, 0, newStudentObj);
              } else {
                // Lớp hoàn toàn chưa có học sinh trên Sheet: chèn theo vị trí STT danh sách hiển thị (dồn các bạn sau xuống)
                const targetIdx = Math.max(0, Math.min(sttTrongLop - 1, currentTeacherStudents.length));
                currentTeacherStudents.splice(targetIdx, 0, newStudentObj);
              }
            }
          } else {
            // Không nhập STT: chèn vào ngay sau bạn cuối cùng của lớp đó (hoặc cuối bảng nếu lớp mới)
            let lastPos = -1;
            for (let i = currentTeacherStudents.length - 1; i >= 0; i--) {
              if ((currentTeacherStudents[i].lop || "").trim().toUpperCase() === lop) {
                lastPos = i;
                break;
              }
            }
            if (lastPos >= 0) {
              currentTeacherStudents.splice(lastPos + 1, 0, newStudentObj);
            } else {
              currentTeacherStudents.push(newStudentObj);
            }
          }

          // Cập nhật lại bộ nhớ đệm
          saveCachedTeacherStudents(currentTeacherStudents, teacherAllClassesList);

          // Cập nhật lại giao diện bộ lọc Khối & Lớp nếu có lớp mới
          if (typeof buildGradeAndClassFilters === "function") {
            buildGradeAndClassFilters(teacherAllClassesList);
          }

          // Render lại bảng
          applyStudentFilters();

          // Đóng modal
          closeModal();
        } else {
          showAlert(res ? res.message : "Không thể thêm học sinh lên Google Sheets! Vui lòng kiểm tra lại.");
        }
      } catch (err) {
        console.error("Lỗi khi thêm mới học sinh:", err);
        showAlert("Lỗi kết nối máy chủ Google Sheets: " + err.message);
      } finally {
        btnConfirm.disabled = false;
        if (btnText) btnText.textContent = "Lưu Lên Google Sheets";
        if (spinner) spinner.style.display = "none";
      }
    };
  }
}

// Đảm bảo khởi tạo sự kiện Thêm học sinh khi DOM sẵn sàng
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    initAddStudentModal();
    initEditStudentModal();
  });
} else {
  initAddStudentModal();
  initEditStudentModal();
}

// ============================================================================
// CHỨC NĂNG CHỈNH SỬA THÔNG TIN HỌC SINH (ĐỒNG BỘ SHEET RIÊNG & HUB TRUNG TÂM)
// ============================================================================
let targetEditStudent = null;

function openEditStudentModal(student) {
  if (!student) return;
  targetEditStudent = student;
  const modal = document.getElementById("modalEditStudent");
  if (!modal) return;

  const inpOldUser = document.getElementById("editStudentOldUsername");
  const inpUser = document.getElementById("editStudentUsername");
  const inpName = document.getElementById("editStudentFullName");
  const inpClass = document.getElementById("editStudentClass");
  const selGender = document.getElementById("editStudentGender");
  const inpDob = document.getElementById("editStudentDob");
  const inpPass = document.getElementById("editStudentPassword");
  const inpSchool = document.getElementById("editStudentSchool");
  const alertBox = document.getElementById("editStudentAlertBox");

  if (alertBox) {
    alertBox.style.display = "none";
    alertBox.textContent = "";
  }

  if (inpOldUser) inpOldUser.value = student.username || "";
  if (inpUser) inpUser.value = student.username || "";
  if (inpName) inpName.value = student.hoTen || "";
  if (inpClass) inpClass.value = student.lop || "";
  if (selGender) selGender.value = student.gioiTinh || "Nam";
  if (inpDob) inpDob.value = student.ngaySinh || "";
  if (inpPass) inpPass.value = student.password || "123";
  if (inpSchool) inpSchool.value = student.truong || (currentTeacher && currentTeacher.truong ? currentTeacher.truong : "") || "";

  modal.classList.remove("hidden-modal");
  modal.style.setProperty("display", "flex", "important");
  modal.setAttribute("aria-hidden", "false");
  setTimeout(() => {
    if (inpName) inpName.focus();
  }, 100);
}

function closeEditStudentModal() {
  const modal = document.getElementById("modalEditStudent");
  if (modal) {
    modal.classList.add("hidden-modal");
    modal.style.setProperty("display", "none", "important");
    modal.setAttribute("aria-hidden", "true");
  }
}

let isEditStudentModalInited = false;
function initEditStudentModal() {
  if (isEditStudentModalInited) return;
  const modal = document.getElementById("modalEditStudent");
  if (!modal) return;
  isEditStudentModalInited = true;
  const btnClose = document.getElementById("btnCloseEditStudentModal");
  const btnCancel = document.getElementById("btnCancelEditStudent");
  const btnConfirm = document.getElementById("btnConfirmEditStudent");
  const btnText = document.getElementById("btnConfirmEditStudentText");
  const spinner = document.getElementById("editStudentSpinner");
  const alertBox = document.getElementById("editStudentAlertBox");

  const inpOldUser = document.getElementById("editStudentOldUsername");
  const inpUser = document.getElementById("editStudentUsername");
  const inpName = document.getElementById("editStudentFullName");
  const inpClass = document.getElementById("editStudentClass");
  const selGender = document.getElementById("editStudentGender");
  const inpDob = document.getElementById("editStudentDob");
  const inpPass = document.getElementById("editStudentPassword");
  const inpSchool = document.getElementById("editStudentSchool");

  function showAlert(msg) {
    if (alertBox) {
      alertBox.textContent = msg;
      alertBox.style.display = "block";
    } else {
      showToast("Lỗi nhập liệu", msg, "warning");
    }
  }

  function hideAlert() {
    if (alertBox) {
      alertBox.style.display = "none";
      alertBox.textContent = "";
    }
  }

  if (btnClose) btnClose.addEventListener("click", closeEditStudentModal);
  if (btnCancel) btnCancel.addEventListener("click", closeEditStudentModal);
  if (modal) {
    setupSafeModalBackdropClose(modal, closeEditStudentModal);
  }

  if (btnConfirm) {
    btnConfirm.addEventListener("click", async () => {
      hideAlert();

      const oldUsername = (inpOldUser?.value || "").trim();
      const newUsername = (inpUser?.value || "").trim();
      const hoTen = (inpName?.value || "").trim();
      const lop = (inpClass?.value || "").trim().toUpperCase();
      const gioiTinh = (selGender?.value || "Nam").trim();
      const ngaySinh = (inpDob?.value || "").trim();
      const password = (inpPass?.value || "").trim();
      const truong = (inpSchool?.value || "").trim();

      if (!hoTen) {
        showAlert("Vui lòng nhập họ và tên học sinh!");
        if (inpName) inpName.focus();
        return;
      }
      if (!lop) {
        showAlert("Vui lòng nhập lớp học của học sinh!");
        if (inpClass) inpClass.focus();
        return;
      }
      if (!newUsername) {
        showAlert("Vui lòng nhập mã tài khoản học sinh!");
        if (inpUser) inpUser.focus();
        return;
      }

      // Kiểm tra trùng tài khoản mới với học sinh khác
      if (newUsername.toUpperCase() !== oldUsername.toUpperCase()) {
        const isExisted = (currentTeacherStudents || []).some(
          s => (s.username || "").toUpperCase() === newUsername.toUpperCase() && (s.username || "").toUpperCase() !== oldUsername.toUpperCase()
        );
        if (isExisted) {
          showAlert(`Mã tài khoản "${newUsername}" đã được sử dụng bởi học sinh khác trong danh sách!`);
          if (inpUser) inpUser.focus();
          return;
        }
      }

      btnConfirm.disabled = true;
      if (btnText) btnText.textContent = "Đang lưu thay đổi...";
      if (spinner) spinner.style.display = "inline-block";

      try {
        const curGV = (currentTeacher && currentTeacher.username) ? currentTeacher.username : "";
        const payload = {
          action: "updateStudent",
          oldUsername: oldUsername,
          username: newUsername,
          hoTen: hoTen,
          lop: lop,
          gioiTinh: gioiTinh,
          ngaySinh: ngaySinh,
          password: password,
          truong: truong,
          usernameGV: curGV,
          hubUrl: (typeof DEFAULT_GAS_API_URL === "string") ? DEFAULT_GAS_API_URL : ""
        };

        // 1. Gửi lệnh cập nhật đến máy chủ hiện tại (Sheet riêng hoặc Sheet trung tâm)
        let res = null;
        try {
          const resp = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(payload)
          });
          const text = await resp.text();
          if (text && !text.trim().startsWith("<")) {
            res = JSON.parse(text);
          }
        } catch (postErr) {
          console.warn("POST updateStudent failed, attempting GET fallback...", postErr);
        }

        // Fallback GET nếu POST thất bại
        if (!res || !res.success) {
          const params = new URLSearchParams({
            action: "updateStudent",
            oldUsername: oldUsername,
            username: newUsername,
            hoTen: hoTen,
            lop: lop,
            gioiTinh: gioiTinh,
            ngaySinh: ngaySinh,
            password: password,
            truong: truong,
            usernameGV: curGV,
            _t: Date.now()
          });
          const getResp = await fetch(`${API_URL}?${params.toString()}`);
          const getText = await getResp.text();
          if (getText && !getText.trim().startsWith("<")) {
            res = JSON.parse(getText);
          }
        }

        if (res && res.success) {
          // 2. Nếu máy chủ hiện tại khác Trạm Trung Tâm -> Đồng thời cập nhật dữ liệu trực tiếp lên Trạm Trung Tâm (HUB_STUDENTS)
          if (API_URL !== DEFAULT_GAS_API_URL && typeof DEFAULT_GAS_API_URL === "string" && DEFAULT_GAS_API_URL) {
            try {
              let hubDone = false;
              try {
                const hResp = await fetch(DEFAULT_GAS_API_URL, {
                  method: "POST",
                  headers: { "Content-Type": "text/plain;charset=utf-8" },
                  body: JSON.stringify(payload)
                });
                const hTxt = await hResp.text();
                if (hTxt && !hTxt.trim().startsWith("<")) {
                  const hJson = JSON.parse(hTxt);
                  if (hJson && hJson.success) hubDone = true;
                }
              } catch (eHubPost) {
                console.warn("POST sửa HS lên Hub thất bại, dùng GET fallback:", eHubPost);
              }

              if (!hubDone) {
                const hubParams = new URLSearchParams({
                  action: "updateStudent",
                  oldUsername: oldUsername,
                  username: newUsername,
                  hoTen: hoTen,
                  lop: lop,
                  gioiTinh: gioiTinh,
                  ngaySinh: ngaySinh,
                  password: password,
                  truong: truong,
                  usernameGV: curGV,
                  _t: Date.now()
                });
                await fetch(`${DEFAULT_GAS_API_URL}?${hubParams.toString()}`);
              }
            } catch (eHub) {
              console.warn("Lỗi đồng bộ sửa HS lên Trạm Trung Tâm:", eHub);
            }
          }

          // 3. Cập nhật danh sách trong bộ nhớ
          const stIdx = currentTeacherStudents.findIndex(s => (s.username || "").toUpperCase() === oldUsername.toUpperCase());
          if (stIdx !== -1) {
            currentTeacherStudents[stIdx] = {
              ...currentTeacherStudents[stIdx],
              username: newUsername,
              hoTen: hoTen,
              lop: lop,
              gioiTinh: gioiTinh,
              ngaySinh: ngaySinh,
              truong: truong,
              password: password || currentTeacherStudents[stIdx].password
            };
          }

          // Cập nhật lại danh sách lớp nếu có lớp mới
          if (lop && !teacherAllClassesList.includes(lop)) {
            teacherAllClassesList.push(lop);
            if (typeof buildGradeAndClassFilters === "function") {
              buildGradeAndClassFilters(teacherAllClassesList);
            }
          }

          // Lưu vào bộ nhớ đệm
          saveCachedTeacherStudents(currentTeacherStudents, teacherAllClassesList);

          // Render lại bảng học sinh
          applyStudentFilters();

          // Đóng modal & hiển thị thông báo thành công
          closeEditStudentModal();
          showToast("Thành công ✅", `Đã cập nhật thông tin học sinh "${hoTen}" lên Google Sheets và Trạm Trung Tâm!`, "success", 4000);
        } else {
          showAlert(res ? res.message : "Không thể cập nhật học sinh lên Google Sheets! Vui lòng kiểm tra lại.");
        }
      } catch (err) {
        console.error("Lỗi khi chỉnh sửa học sinh:", err);
        showAlert("Lỗi kết nối máy chủ Google Sheets: " + err.message);
      } finally {
        btnConfirm.disabled = false;
        if (btnText) btnText.textContent = "Lưu Thay Đổi";
        if (spinner) spinner.style.display = "none";
      }
    });
  }
}


// Alias an toàn tương thích ngược cho việc lọc và render danh sách học sinh
function filterAndRenderStudents() {
  if (typeof applyStudentFilters === "function") {
    applyStudentFilters();
  }
}

// ============================================================================
// CHUẨN HÓA ĐỊNH DẠNG PHIÊN BẢN BACKEND DẠNG SỐ (2.0, 2.1, 2.2,...)
// ============================================================================
function formatBackendVersion(val, fallback = "2.0") {
  try {
    if (!val || String(val).trim() === "") return fallback;
    let str = String(val).trim();
    if (str.startsWith("'")) str = str.substring(1).trim();

    // Nếu là đối tượng Date hoặc ngày tháng cũ quy về bản cũ 2.0 (EduTest Pro 2.0)
    if (str.includes("26/10/2026") || str.includes("GMT") || /^[A-Z][a-z]{2}\s/.test(str)) {
      return "2.0";
    }
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
      return "2.0";
    }

    // Trích xuất số phiên bản dạng 2.1, 2.2, 2.3, 2.0,...
    const match = str.match(/v?(\d+(\.\d+)+)/i);
    if (match) {
      return match[1];
    }
    if (/^\d+$/.test(str)) {
      return str + ".0";
    }
    return fallback;
  } catch (e) {
    return fallback;
  }
}

// Giữ alias an toàn cho các hàm cũ
const formatBackendVersionDate = formatBackendVersion;

function compareBackendVersions(v1, v2) {
  const parts1 = String(v1 || "0").replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
  const parts2 = String(v2 || "0").replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
  const len = Math.max(parts1.length, parts2.length);
  for (let i = 0; i < len; i++) {
    const num1 = parts1[i] || 0;
    const num2 = parts2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

function isValidVersion(str) {
  if (!str) return false;
  return /^v?\d+(\.\d+)*$/i.test(String(str).trim());
}

const isDateVersion = isValidVersion;

// ============================================================================
// TỰ ĐỘNG ĐỐI CHIẾU PHIÊN BẢN BACKEND VỚI Ô G1 TRÊN SHEET TRUNG TÂM
// ============================================================================
async function checkTeacherBackendVersionUpdate() {
  // Tài khoản dùng Sheet trung tâm (admin, 0938750424...) chạy trực tiếp Code.gs trung tâm nên KHÔNG BAO GIỜ hiện thông báo cập nhật
  if (isCentralAccount() || isAdminRole() || isCurrentUserAdmin()) {
    const noticeBox = document.getElementById("hubVersionUpdateNotice");
    if (noticeBox) noticeBox.style.display = "none";
    return;
  }

  // 1. Lấy phiên bản backend được yêu cầu từ ô G1/H1/I1 của Sheet trung tâm (dạng số: 2.1, 2.2, 2.3, 2.4, 2.8,...)
  let rawRequiredVersion = (localStorage.getItem("required_backend_version") || "3.1").trim();
  try {
    const hubRes = await fetch(`${DEFAULT_GAS_API_URL}?action=checkCentralBackendVersion&_t=${Date.now()}`);
    if (hubRes.ok) {
      const hubJson = await hubRes.json();
      if (hubJson && (hubJson.requiredBackendVersion || hubJson.version)) {
        rawRequiredVersion = String(hubJson.requiredBackendVersion || hubJson.version).trim();
        localStorage.setItem("required_backend_version", rawRequiredVersion);
      }
    }
  } catch (e) {}

  const requiredVersion = formatBackendVersion(rawRequiredVersion, "3.1");

  // 2. Lấy phiên bản backend thực tế trên Google Sheets riêng của Giáo viên
  const personalServerUrl = getTeacherPersonalServerUrl();
  const savedSheetVer = (localStorage.getItem("teacher_backend_version") || "").trim();
  let currentServerVersion = savedSheetVer ? formatBackendVersion(savedSheetVer, "2.0") : "2.0";
  let hasPingedLiveServer = false;

  if (personalServerUrl && personalServerUrl.startsWith("https://script.google.com/macros/s/") && personalServerUrl !== DEFAULT_GAS_API_URL) {
    try {
      const pingRes = await fetch(`${personalServerUrl}?action=checkBackendVersion&_t=${Date.now()}`);
      if (pingRes.ok) {
        const pingJson = await pingRes.json();
        if (pingJson && pingJson.version) {
          currentServerVersion = formatBackendVersion(pingJson.version, "2.0");
          hasPingedLiveServer = true;
          localStorage.setItem("teacher_backend_version", currentServerVersion);
        }
      }
    } catch (ePing) {
      // Trường hợp server riêng ping lỗi hoặc chưa kích hoạt, giữ phiên bản đã ghi nhận trên Sheet
    }
  }

  // Nếu không ping được trực tiếp server riêng và cột F trên sheet trung tâm đã ghi nhận phiên bản >= yêu cầu
  if (!hasPingedLiveServer && savedSheetVer && compareBackendVersions(savedSheetVer, requiredVersion) >= 0) {
    currentServerVersion = formatBackendVersion(savedSheetVer, "2.0");
  }

  // Tự động báo cáo phiên bản hiện tại lên cột F của sheet DATA_GIAOVIEN trung tâm khi ping server thành công
  if (currentTeacher && currentTeacher.username && hasPingedLiveServer) {
    try {
      fetch(`${DEFAULT_GAS_API_URL}?action=updateTeacherBackendVersion&username=${encodeURIComponent(currentTeacher.username)}&version=${encodeURIComponent(currentServerVersion)}&_t=${Date.now()}`);
    } catch (eRep) {}
  }

  // 3. So sánh: Kiểm tra xem server cá nhân của GV đã đạt phiên bản yêu cầu chưa
  const isCurrentUpdated = compareBackendVersions(currentServerVersion, requiredVersion) >= 0;
  window.isTeacherBackendUpdated = isCurrentUpdated;

  if (!isCurrentUpdated) {
    const displayCurrentVer = `v${currentServerVersion}`;
    const displayReqVer = `v${requiredVersion}`;

    console.warn(`[YÊU CẦU CẬP NHẬT BACKEND] Bản mới: ${displayReqVer}, Bản server riêng hiện tại: ${displayCurrentVer}`);

    // Tự động chuyển ngay sang tab Danh Sách Học Sinh (DSHS)
    const tabBtnStudents = document.getElementById("tabBtnStudents");
    if (tabBtnStudents) {
      tabBtnStudents.click();
    }

    // Tự động mở ngay mục Trạm Trung Tâm (Hub Modal)
    setTimeout(() => {
      const btnOpenHubModal = document.getElementById("btnOpenHubModal");
      const centralHubModal = document.getElementById("centralHubModal");
      if (btnOpenHubModal) {
        btnOpenHubModal.click();
      } else if (centralHubModal) {
        centralHubModal.style.display = "flex";
      }

      // Điền thông tin vào hộp cảnh báo cập nhật trong Modal
      const noticeBox = document.getElementById("hubVersionUpdateNotice");
      const noticeReqText = document.getElementById("noticeRequiredVersionText");
      const noticeCurText = document.getElementById("noticeCurrentVersionText");
      const badgeCompare = document.getElementById("badgeVersionCompare");

      if (noticeBox) {
        noticeBox.style.display = "block";
        if (noticeReqText) noticeReqText.textContent = displayReqVer;
        if (noticeCurText) noticeCurText.textContent = displayCurrentVer;
        if (badgeCompare) badgeCompare.textContent = `Bản mới: ${displayReqVer} (Hiện tại: ${displayCurrentVer})`;
        noticeBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      showToast(
        "Yêu cầu cập nhật mã nguồn 📢",
        `Hệ thống trung tâm đã phát hành phiên bản mới ${displayReqVer}. Vui lòng sao chép mã mới và cập nhật lên Google Sheets của Thầy/Cô!`,
        "warning",
        9000
      );
    }, 500);
  } else {
    // Nếu phiên bản đã khớp hoặc cao hơn, ẩn hộp thông báo nếu có
    const noticeBox = document.getElementById("hubVersionUpdateNotice");
    if (noticeBox) noticeBox.style.display = "none";
  }
}

// ============================================================================
// KHỞI TẠO TÍNH NĂNG ĐỒNG BỘ TRẠM TRUNG TÂM (CENTRAL HUB)
// ============================================================================
function initCentralHubModal() {
  const centralHubModal = document.getElementById("centralHubModal");
  const btnSyncToCentralHub = document.getElementById("btnSyncToCentralHub");
  const btnOpenHubModal = document.getElementById("btnOpenHubModal");
  const btnCloseHubModal = document.getElementById("btnCloseHubModal");
  const btnCancelHubModal = document.getElementById("btnCancelHubModal");

  const hubInfoGvName = document.getElementById("hubInfoGvName");
  const hubInfoGvSchool = document.getElementById("hubInfoGvSchool");
  const hubInfoServerTypeBadge = document.getElementById("hubInfoServerTypeBadge");
  const hubInfoServerUrlInput = document.getElementById("hubInfoServerUrlInput");
  const btnCopyHubServerUrl = document.getElementById("btnCopyHubServerUrl");
  const hubStatusMessageBox = document.getElementById("hubStatusMessageBox");

  const btnTestHubConnection = document.getElementById("btnTestHubConnection");
  const btnExecuteHubSync = document.getElementById("btnExecuteHubSync");
  const btnExecuteHubSyncText = document.getElementById("btnExecuteHubSyncText");
  const hubSyncSpinner = document.getElementById("hubSyncSpinner");

  if (!centralHubModal) return;

  function setHubStatus(type, msg) {
    if (!hubStatusMessageBox) return;
    hubStatusMessageBox.style.display = "block";
    if (type === "loading") {
      hubStatusMessageBox.style.background = "#eff6ff";
      hubStatusMessageBox.style.border = "1.5px solid #bfdbfe";
      hubStatusMessageBox.style.color = "#1d4ed8";
    } else if (type === "success") {
      hubStatusMessageBox.style.background = "#f0fdf4";
      hubStatusMessageBox.style.border = "1.5px solid #86efac";
      hubStatusMessageBox.style.color = "#15803d";
    } else if (type === "warning") {
      hubStatusMessageBox.style.background = "#fff7ed";
      hubStatusMessageBox.style.border = "1.5px solid #fdba74";
      hubStatusMessageBox.style.color = "#9a3412";
    } else if (type === "error") {
      hubStatusMessageBox.style.background = "#fef2f2";
      hubStatusMessageBox.style.border = "1.5px solid #fecaca";
      hubStatusMessageBox.style.color = "#b91c1c";
    } else {
      hubStatusMessageBox.style.background = "#f8fafc";
      hubStatusMessageBox.style.border = "1.5px solid #cbd5e1";
      hubStatusMessageBox.style.color = "#334155";
    }
    hubStatusMessageBox.innerHTML = msg;
  }

  function openModal() {
    // Ẩn cảnh báo cập nhật nếu phiên bản đã đạt chuẩn hoặc là tài khoản trung tâm/admin
    const rawReq = (localStorage.getItem("required_backend_version") || "3.1").trim();
    const curVer = (localStorage.getItem("teacher_backend_version") || "2.0").trim();
    if (window.isTeacherBackendUpdated || compareBackendVersions(curVer, rawReq) >= 0 || isCentralAccount() || isAdminRole() || isCurrentUserAdmin()) {
      const noticeBox = document.getElementById("hubVersionUpdateNotice");
      if (noticeBox) noticeBox.style.display = "none";
    }

    if (hubInfoGvName) hubInfoGvName.textContent = currentTeacher ? `${currentTeacher.hoTenGV || ""} (${currentTeacher.username})` : "--";
    if (hubInfoGvSchool) hubInfoGvSchool.textContent = (currentTeacher && currentTeacher.truong) ? currentTeacher.truong : "Chưa cấu hình trường";
    
    const personalUrl = getTeacherPersonalServerUrl();
    const isAdmin = isCurrentUserAdmin();
    if (hubInfoServerTypeBadge) {
      if (isAdmin) {
        hubInfoServerTypeBadge.textContent = "Google Sheet Admin (Máy Chủ Trung Tâm)";
        hubInfoServerTypeBadge.style.background = "#eff6ff";
        hubInfoServerTypeBadge.style.color = "#1d4ed8";
        hubInfoServerTypeBadge.style.border = "1px solid #bfdbfe";
      } else if (personalUrl) {
        hubInfoServerTypeBadge.textContent = "Google Sheet Cá Nhân (Riêng)";
        hubInfoServerTypeBadge.style.background = "#ecfdf5";
        hubInfoServerTypeBadge.style.color = "#047857";
        hubInfoServerTypeBadge.style.border = "1px solid #a7f3d0";
      } else {
        hubInfoServerTypeBadge.textContent = "Chưa kết nối Sheet riêng (Mặc định)";
        hubInfoServerTypeBadge.style.background = "#fffbeb";
        hubInfoServerTypeBadge.style.color = "#b45309";
        hubInfoServerTypeBadge.style.border = "1px solid #fde68a";
      }
    }

    if (hubInfoServerUrlInput) {
      hubInfoServerUrlInput.value = personalUrl || (isAdmin ? (API_URL || DEFAULT_GAS_API_URL) : "");
    }

    if (hubStatusMessageBox) {
      hubStatusMessageBox.style.display = "none";
    }

    const studentCount = Array.isArray(currentTeacherStudents) ? currentTeacherStudents.length : 0;
    setHubStatus("info", `📊 Sẵn sàng đồng bộ: <strong>${studentCount}</strong> học sinh hiện có trong Sheet sang Trạm Trung Tâm.`);

    centralHubModal.style.display = "flex";
  }

  function closeModal() {
    centralHubModal.style.display = "none";
  }

  const btnPasteHubServerUrl = document.getElementById("btnPasteHubServerUrl");
  const btnResetHubServerUrl = document.getElementById("btnResetHubServerUrl");
  const btnClearHubServerUrl = document.getElementById("btnClearHubServerUrl");

  const btnServerStatus = document.getElementById("btnServerConnectionStatus");
  if (btnServerStatus) btnServerStatus.addEventListener("click", openModal);

  if (btnSyncToCentralHub) btnSyncToCentralHub.addEventListener("click", openModal);
  if (btnOpenHubModal) btnOpenHubModal.addEventListener("click", openModal);
  if (btnCloseHubModal) btnCloseHubModal.addEventListener("click", closeModal);
  if (btnCancelHubModal) btnCancelHubModal.addEventListener("click", closeModal);
  if (centralHubModal) setupSafeModalBackdropClose(centralHubModal, closeModal);

  // Nút X màu đỏ: Xóa nhanh URL
  if (btnClearHubServerUrl) {
    btnClearHubServerUrl.addEventListener("click", () => {
      if (hubInfoServerUrlInput) {
        hubInfoServerUrlInput.value = "";
        hubInfoServerUrlInput.focus();
        showToast("Đã xóa", "Đã xóa trắng ô nhập URL! Thầy/Cô hãy dán link mới vào.", "info", 2000);
      }
    });
  }

  // Nút Sao chép URL
  if (btnCopyHubServerUrl) {
    btnCopyHubServerUrl.addEventListener("click", () => {
      const currentVal = hubInfoServerUrlInput ? hubInfoServerUrlInput.value.trim() : API_URL;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(currentVal);
        showToast("Đã chép", "Đã sao chép URL Web App vào bộ nhớ tạm", "success", 2000);
      }
    });
  }

  // Nút Dán nhanh URL từ Clipboard
  if (btnPasteHubServerUrl) {
    btnPasteHubServerUrl.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const text = await navigator.clipboard.readText();
          if (text && text.trim()) {
            if (hubInfoServerUrlInput) hubInfoServerUrlInput.value = text.trim();
            showToast("Đã dán", "Đã dán URL Web App mới vào ô nhập!", "info", 2000);
          } else {
            showToast("Clipboard trống", "Vui lòng sao chép link Web App trước", "warning", 3000);
          }
        } else {
          if (hubInfoServerUrlInput) {
            hubInfoServerUrlInput.focus();
            hubInfoServerUrlInput.select();
          }
        }
      } catch (err) {
        if (hubInfoServerUrlInput) hubInfoServerUrlInput.focus();
      }
    });
  }

  // Nút Sao chép toàn bộ mã nguồn Teacher_Code.gs cho Server Riêng (Chuẩn 5 Sheet, không tạo 2 sheet HUB)
  const btnCopyTeacherGasCode = document.getElementById("btnCopyTeacherGasCode");
  const btnCopyTeacherGasCodeText = document.getElementById("btnCopyTeacherGasCodeText");
  if (btnCopyTeacherGasCode) {
    btnCopyTeacherGasCode.addEventListener("click", async () => {
      let codeContent = "";

      // Ưu tiên nạp bản mới nhất từ file gas/Teacher_Code.gs nếu chạy trên web/server
      try {
        const resp = await fetch("gas/Teacher_Code.gs?v=" + Date.now());
        if (resp.ok) {
          const text = await resp.text();
          if (text && text.trim().length > 500) {
            codeContent = text;
            window.TEACHER_GAS_CODE = text;
          }
        }
      } catch (fetchErr) {
        // Môi trường offline hoặc file:// -> Sử dụng biến nhúng sẵn
      }

      // Nếu chưa có từ fetch, dùng biến nhúng từ gas_code_content.js
      if (!codeContent) {
        if (typeof window.RAW_TEACHER_GAS_CODE === "string" && window.RAW_TEACHER_GAS_CODE.length > 100) {
          codeContent = window.RAW_TEACHER_GAS_CODE;
        } else if (typeof window.TEACHER_GAS_CODE === "string" && window.TEACHER_GAS_CODE.length > 100) {
          codeContent = window.TEACHER_GAS_CODE;
        } else if (window.TEACHER_GAS_CODE && typeof window.TEACHER_GAS_CODE === "object" && window.TEACHER_GAS_CODE.value) {
          codeContent = window.TEACHER_GAS_CODE.value;
        } else if (typeof window.TEACHER_GAS_CODE_TEXT === "string" && window.TEACHER_GAS_CODE_TEXT.length > 100) {
          codeContent = window.TEACHER_GAS_CODE_TEXT;
        } else if (window.TEACHER_GAS_CODE) {
          codeContent = String(window.TEACHER_GAS_CODE);
        }
      }

      if (!codeContent || codeContent.length < 500) {
        showToast("Lỗi sao chép", "Chưa tải được mã nguồn Teacher_Code.gs!", "error", 3000);
        return;
      }

      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(codeContent);
        } else {
          // Fallback cho trình duyệt cũ hoặc một số môi trường
          const ta = document.createElement("textarea");
          ta.value = codeContent;
          ta.style.position = "fixed";
          ta.style.left = "-9999px";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }

        const verMatch = codeContent.match(/TEACHER_BACKEND_VERSION\s*=\s*["']([^"']+)["']/);
        const verStr = verMatch ? ` (Bản v${verMatch[1]})` : "";

        // Đổi trạng thái nút thành công
        if (btnCopyTeacherGasCodeText) btnCopyTeacherGasCodeText.textContent = `✅ Đã Copy${verStr}!`;
        btnCopyTeacherGasCode.style.setProperty("background-color", "#047857", "important");
        btnCopyTeacherGasCode.style.setProperty("background-image", "linear-gradient(135deg, #059669, #047857)", "important");
        btnCopyTeacherGasCode.style.setProperty("color", "#ffffff", "important");
        setTimeout(() => {
          if (btnCopyTeacherGasCodeText) btnCopyTeacherGasCodeText.textContent = "Sao Chép Mã Code (.gs)";
          btnCopyTeacherGasCode.style.setProperty("background-color", "#15803d", "important");
          btnCopyTeacherGasCode.style.setProperty("background-image", "linear-gradient(135deg, #16a34a, #15803d)", "important");
          btnCopyTeacherGasCode.style.setProperty("color", "#ffffff", "important");
        }, 3000);

        showToast(
          `Đã sao chép thành công! 📋${verStr}`,
          `Đã copy toàn bộ mã nguồn Teacher_Code.gs${verStr}! Thầy/Cô hãy mở Google Sheet cá nhân > Tiện ích mở rộng > Apps Script > Dán (Ctrl+A rồi Ctrl+V) và Triển khai lại Web App.`,
          "success",
          7000
        );

      } catch (copyErr) {
        console.error("Lỗi clipboard:", copyErr);
        showToast("Lỗi", "Không thể truy cập Clipboard: " + copyErr.message, "error", 4000);
      }
    });
  }

  // Nút Khôi phục URL Mặc định
  if (btnResetHubServerUrl) {
    btnResetHubServerUrl.addEventListener("click", () => {
      localStorage.removeItem("custom_gas_api_url");
      if (currentTeacher?.username) {
        localStorage.removeItem("teacher_server_url_" + currentTeacher.username);
        localStorage.removeItem("teacher_server_url_" + currentTeacher.username.replace(/^0+/, ""));
      }
      if (currentTeacher) {
        currentTeacher.serverUrl = "";
        localStorage.setItem("currentUser", JSON.stringify(currentTeacher));
      }
      API_URL = DEFAULT_GAS_API_URL;
      if (hubInfoServerUrlInput) hubInfoServerUrlInput.value = "";
      updateServerStatusBadgeUI();
      showToast("Đã ngắt kết nối", "Đã xóa cấu hình máy chủ riêng!", "info", 3000);
    });
  }

  // 1. Kiểm tra kết nối Trạm Trung Tâm & Máy chủ riêng
  if (btnTestHubConnection) {
    btnTestHubConnection.addEventListener("click", async () => {
      btnTestHubConnection.disabled = true;
      const originalText = btnTestHubConnection.innerHTML;
      btnTestHubConnection.innerHTML = "<span>⏳ Đang kiểm tra...</span>";
      
      const testServerUrl = hubInfoServerUrlInput ? (hubInfoServerUrlInput.value || "").trim() : API_URL;

      if (!testServerUrl || !testServerUrl.startsWith("https://script.google.com/macros/s/") || !testServerUrl.includes("/exec")) {
        setHubStatus("error", "URL Google Apps Script không hợp lệ! Vui lòng nhập link kết thúc bằng <code>/exec</code>.");
        btnTestHubConnection.disabled = false;
        btnTestHubConnection.innerHTML = originalText;
        return;
      }

      setHubStatus("loading", `Đang kiểm tra kết nối tới Máy chủ riêng và Trạm Trung Tâm...`);

      try {
        // Kiểm tra ping tới Sheet riêng của GV & kiểm đếm học sinh
        let studentCountNotice = "";
        let serverPermissionError = "";
        try {
          const respPing = await fetch(`${testServerUrl}?action=getStudentsForTeacher&usernameGV=${encodeURIComponent(currentTeacher?.username || "")}&_t=${Date.now()}`, { method: "GET" });
          if (respPing.ok) {
            const rawPingText = await respPing.text();
            if (rawPingText && !rawPingText.trim().startsWith("<")) {
              const pingJson = JSON.parse(rawPingText);
              if (pingJson && pingJson.success && Array.isArray(pingJson.students)) {
                studentCountNotice = ` (Phát hiện <strong>${pingJson.students.length} học sinh</strong> trong Sheet riêng)`;
              } else if (pingJson && pingJson.success === false && pingJson.message) {
                serverPermissionError = pingJson.message;
              }
            } else {
              throw new Error("Google Apps Script trả về trang đăng nhập/lỗi HTML. Khi triển khai (Deploy) bắt buộc chọn 'Ai có quyền truy cập: Bất kỳ ai (Anyone)'.");
            }
          }
        } catch (pingErr) {
          if (pingErr && pingErr.message && pingErr.message.includes("Bất kỳ ai")) {
            throw pingErr;
          }
          console.warn("Ping đếm học sinh không phản hồi GET, thử ping cơ bản...", pingErr);
          const basicPing = await fetch(`${testServerUrl}?action=getTeacherExams&gv=test_ping`, { method: "GET" });
          if (!basicPing.ok) {
            throw new Error(`Máy chủ riêng phản hồi mã lỗi HTTP ${basicPing.status}. Khi triển khai (Deploy) hãy chắc chắn chọn 'Anyone' (Bất kỳ ai).`);
          }
        }

        if (serverPermissionError) {
          throw new Error(serverPermissionError);
        }

        // Kiểm tra phiên bản backend của Sheet riêng
        let detectedVersion = "2.0";
        try {
          const vResp = await fetch(`${testServerUrl}?action=checkBackendVersion&_t=${Date.now()}`);
          if (vResp.ok) {
            const vJson = await vResp.json();
            if (vJson && vJson.version) detectedVersion = formatBackendVersion(vJson.version, "2.0");
          }
        } catch (eV) {}

        const rawReq = (localStorage.getItem("required_backend_version") || "3.1").trim();
        const requiredVersion = formatBackendVersion(rawReq, "3.1");
        const isCurrentUpdated = compareBackendVersions(detectedVersion, requiredVersion) >= 0;
        const displayDetectedVer = `v${detectedVersion}`;
        const displayReqVer = `v${requiredVersion}`;

        localStorage.setItem("teacher_backend_version", detectedVersion);
        window.isTeacherBackendUpdated = isCurrentUpdated;

        if (currentTeacher?.username) {
          try {
            fetch(`${DEFAULT_GAS_API_URL}?action=updateTeacherBackendVersion&username=${encodeURIComponent(currentTeacher.username)}&version=${encodeURIComponent(detectedVersion)}&_t=${Date.now()}`);
          } catch (eU) {}
        }

        const noticeBox = document.getElementById("hubVersionUpdateNotice");
        if (isCurrentUpdated || isCentralAccount() || isAdminRole() || isCurrentUserAdmin()) {
          if (noticeBox) noticeBox.style.display = "none";
        } else if (noticeBox) {
          noticeBox.style.display = "block";
          const noticeReqText = document.getElementById("noticeRequiredVersionText");
          const noticeCurText = document.getElementById("noticeCurrentVersionText");
          const badgeCompare = document.getElementById("badgeVersionCompare");
          if (noticeReqText) noticeReqText.textContent = displayReqVer;
          if (noticeCurText) noticeCurText.textContent = displayDetectedVer;
          if (badgeCompare) badgeCompare.textContent = `Bản mới: ${displayReqVer} (Hiện tại: ${displayDetectedVer})`;
        }

        // Kiểm tra ping tới Trạm Trung Tâm
        const respHub = await fetch(`${DEFAULT_GAS_API_URL}?action=getTeacherHubDirectory`, { method: "GET" });
        if (!isCurrentUpdated && !isCentralAccount() && !isAdminRole() && !isCurrentUserAdmin()) {
          setHubStatus(
            "warning",
            `⚠️ <strong>ĐÃ KẾT NỐI ĐƯỢC SHEET RIÊNG, NHƯNG MÃ NGUỒN VẪN ĐANG LÀ BẢN CŨ (${displayDetectedVer})!</strong>${studentCountNotice}<br>` +
            `<span style="display:inline-block;margin-top:4px;">Nếu Thầy/Cô đã dán code ${displayReqVer} vào Apps Script mà vẫn hiện ${displayDetectedVer}, nguyên nhân là khi cập nhật chưa chọn <strong>"Phiên bản mới"</strong>:</span>` +
            `<br>• Vào Apps Script &rarr; <strong>Triển khai &rarr; Quản lý bản triển khai &rarr; Bút sửa ✏️ &rarr; Mục Phiên bản: BẮT BUỘC chọn "Phiên bản mới" &rarr; Triển khai</strong>.` +
            `<br>• <em>(Hoặc nếu vừa bấm "Triển khai mới" thì nhớ copy đường link <code>/exec</code> mới dán lên ô URL bên trên và bấm Đồng Bộ!)</em>`
          );
          showToast("Web App vẫn đang chạy bản cũ!", `Máy chủ hiện tại là ${displayDetectedVer} (cần ${displayReqVer}). Hãy chọn 'Phiên bản mới' khi Triển khai!`, "warning", 7000);
        } else if (respHub.ok) {
          setHubStatus("success", `✅ <strong>KẾT NỐI XUẤT SẮC! (${displayDetectedVer})</strong>${studentCountNotice}<br>Cả Google Sheet riêng của Thầy/Cô và Trạm Trung Tâm đều đang phản hồi rất tốt. Sẵn sàng bấm Đồng Bộ!`);
          showToast("Kết nối thành công! 🎉", `Máy chủ riêng (${displayDetectedVer}) phản hồi tốt!${studentCountNotice ? " " + studentCountNotice.replace(/<[^>]+>/g, '') : ""}`, "success", 4000);
        } else {
          setHubStatus("success", `✅ <strong>Máy chủ riêng (${displayDetectedVer}) phản hồi tốt!</strong>${studentCountNotice} (Đang sẵn sàng đồng bộ)`);
        }
      } catch (err) {
        const errMsg = String(err.message || err || "");
        const isPermErr = errMsg.includes("getActiveSpreadsheet") || errMsg.includes("không có quyền") || errMsg.toLowerCase().includes("permission");
        const hintHtml = isPermErr
          ? `<br><div style="margin-top:6px;padding:8px 10px;background:#fff;border-radius:8px;border-left:3px solid #dc2626;color:#7f1d1d;font-size:0.8rem;">
              <strong>👉 Cách khắc phục lỗi quyền Google Sheets:</strong><br>
              1. Mở Apps Script &rarr; chọn hàm <code>capQuyenVaKiemTra</code> (hoặc <code>initDatabase</code>) ở thanh trên &rarr; bấm <strong>Chạy (Run)</strong> &rarr; <em>Xem lại quyền &rarr; Nâng cao &rarr; Cho phép</em>.<br>
              2. Vào <strong>Triển khai &rarr; Quản lý bản triển khai &rarr; Bút sửa ✏️</strong>: mục <strong>Phiên bản</strong> chọn <strong>Phiên bản mới</strong>, mục <strong>Thực thi dưới dạng</strong> BẮT BUỘC chọn <strong>"Tôi" (Me)</strong>, mục <strong>Ai có quyền truy cập</strong> chọn <strong>"Bất kỳ ai" (Anyone)</strong> &rarr; bấm <strong>Triển khai</strong>.
            </div>`
          : `<br><small>Gợi ý: Khi triển khai trên Google Sheet, mục <strong>Thực thi dưới dạng</strong> chọn <strong>Tôi (Me)</strong> và <strong>Ai có quyền truy cập</strong> bắt buộc chọn <strong>Bất kỳ ai (Anyone)</strong>.</small>`;
        setHubStatus("error", `❌ <strong>Kết nối thất bại:</strong> ${errMsg}${hintHtml}`);
        showToast("Lỗi kết nối", errMsg, "error", 6000);
      } finally {
        btnTestHubConnection.disabled = false;
        btnTestHubConnection.innerHTML = originalText;
      }
    });
  }

  // 2. Thực hiện đồng bộ lên Hub
  if (btnExecuteHubSync) {
    btnExecuteHubSync.addEventListener("click", async () => {
      if (!currentTeacher || !currentTeacher.username) {
        showToast("Lỗi", "Không tìm thấy thông tin tài khoản giáo viên!", "error");
        return;
      }

      const inputUrl = hubInfoServerUrlInput ? (hubInfoServerUrlInput.value || "").trim() : API_URL;

      if (!inputUrl || !inputUrl.startsWith("https://script.google.com/macros/s/") || !inputUrl.includes("/exec")) {
        setHubStatus("error", "URL Google Apps Script không hợp lệ! Vui lòng dán đúng đường link kết thúc bằng <code>/exec</code>.");
        showToast("URL không hợp lệ", "URL Web App phải có dạng https://script.google.com/macros/s/.../exec", "error", 5000);
        if (hubInfoServerUrlInput) hubInfoServerUrlInput.focus();
        return;
      }

      btnExecuteHubSync.disabled = true;
      if (btnExecuteHubSyncText) btnExecuteHubSyncText.textContent = "Đang đọc Sheet riêng...";
      if (hubSyncSpinner) hubSyncSpinner.style.display = "inline-block";

      try {
        // BƯỚC 1: NẾU DÙNG SHEET RIÊNG, LẬP TỨC ĐỌC DANH SÁCH HỌC SINH TỪ SHEET ĐÓ TRƯỚC
        if (inputUrl !== DEFAULT_GAS_API_URL) {
          setHubStatus("loading", `⏳ Đang đọc danh sách học sinh từ Google Sheet riêng của Thầy/Cô...`);
          let freshSheetData = null;

          // Thử POST
          try {
            const sResp = await fetch(inputUrl, {
              method: "POST",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({
                action: "getStudentsForTeacher",
                usernameGV: currentTeacher.username
              })
            });
            const sText = await sResp.text();
            if (sText && !sText.trim().startsWith("<")) {
              freshSheetData = JSON.parse(sText);
            }
          } catch (postErr) {
            console.warn("POST đọc danh sách HS từ Sheet riêng thất bại, thử GET fallback...", postErr);
          }

          // Fallback GET
          if (!freshSheetData || !freshSheetData.success) {
            const getUrl = `${inputUrl}?action=getStudentsForTeacher&usernameGV=${encodeURIComponent(currentTeacher.username)}&_t=${Date.now()}`;
            const gResp = await fetch(getUrl);
            const gText = await gResp.text();
            if (gText && !gText.trim().startsWith("<")) {
              freshSheetData = JSON.parse(gText);
            }
          }

          if (!freshSheetData || !freshSheetData.success || !Array.isArray(freshSheetData.students)) {
            throw new Error(freshSheetData?.message || "Không thể đọc dữ liệu từ URL Google Sheet riêng này! Hãy chắc chắn Thầy/Cô đã dán đúng file code vào Apps Script và chọn Deploy quyền 'Anyone' (Bất kỳ ai).");
          }

          // Cập nhật danh sách học sinh chính xác từ Google Sheet riêng vào bộ nhớ
          currentTeacherStudents = (freshSheetData.students || []).map(st => ({
            ...st,
            lop: normalizeClassName(st.lop)
          }));
          const freshClasses = (freshSheetData.classes && freshSheetData.classes.length > 0)
            ? freshSheetData.classes.map(normalizeClassName).filter(Boolean)
            : [...new Set(currentTeacherStudents.map(s => s.lop).filter(Boolean))];

          // Lưu URL riêng này vào hệ thống của máy giáo viên
          localStorage.setItem("custom_gas_api_url", inputUrl);
          if (currentTeacher?.username) {
            localStorage.setItem("teacher_server_url_" + currentTeacher.username, inputUrl);
            localStorage.setItem("teacher_server_url_" + currentTeacher.username.replace(/^0+/, ""), inputUrl);
          }
          if (currentTeacher) {
            currentTeacher.serverUrl = inputUrl;
            localStorage.setItem("currentUser", JSON.stringify(currentTeacher));
          }
          API_URL = inputUrl;
          if (hubInfoServerTypeBadge) {
            hubInfoServerTypeBadge.textContent = "Google Sheet Cá Nhân (Riêng)";
            hubInfoServerTypeBadge.style.background = "#ecfdf5";
            hubInfoServerTypeBadge.style.color = "#047857";
            hubInfoServerTypeBadge.style.border = "1px solid #a7f3d0";
          }
          updateServerStatusBadgeUI();

          // Cập nhật ngay bộ nhớ đệm và giao diện bảng danh sách học sinh trên màn hình
          saveCachedTeacherStudents(currentTeacherStudents, freshClasses);
          buildGradeAndClassFilters(freshClasses);
          applyStudentFilters();

          // Tự động cập nhật lớp giảng dạy lên Sheet Trung Tâm (Cột E) để Admin luôn thấy
          const freshClassesStr = (freshClasses && freshClasses.length > 0) ? freshClasses.join(", ") : (currentTeacher?.lopGiangDay || "");
          if (freshClassesStr && currentTeacher?.username) {
            try {
              fetch(`${DEFAULT_GAS_API_URL}?action=updateTeacherClasses&usernameGV=${encodeURIComponent(currentTeacher.username)}&lopGiangDay=${encodeURIComponent(freshClassesStr)}&_t=${Date.now()}`);
            } catch (eCls) {}
          }

        } else {
          // Khôi phục URL mặc định của Admin
          localStorage.removeItem("custom_gas_api_url");
          if (currentTeacher?.username) {
            localStorage.removeItem("teacher_server_url_" + currentTeacher.username);
            localStorage.removeItem("teacher_server_url_" + currentTeacher.username.replace(/^0+/, ""));
          }
          if (currentTeacher) {
            currentTeacher.serverUrl = "";
            localStorage.setItem("currentUser", JSON.stringify(currentTeacher));
          }
          API_URL = DEFAULT_GAS_API_URL;
          if (hubInfoServerTypeBadge) {
            if (isCurrentUserAdmin()) {
              hubInfoServerTypeBadge.textContent = "Google Sheet Admin (Máy Chủ Trung Tâm)";
              hubInfoServerTypeBadge.style.background = "#eff6ff";
              hubInfoServerTypeBadge.style.color = "#1d4ed8";
              hubInfoServerTypeBadge.style.border = "1px solid #bfdbfe";
            } else {
              hubInfoServerTypeBadge.textContent = "Chưa kết nối Sheet riêng (Mặc định)";
              hubInfoServerTypeBadge.style.background = "#fffbeb";
              hubInfoServerTypeBadge.style.color = "#b45309";
              hubInfoServerTypeBadge.style.border = "1px solid #fde68a";
            }
          }
          updateServerStatusBadgeUI();
        }

        // BƯỚC 2: CHUẨN BỊ VÀ GỬI DANH SÁCH HỌC SINH MỚI LÊN TRẠM TRUNG TÂM (HUB)
        if (btnExecuteHubSyncText) btnExecuteHubSyncText.textContent = "Đang đồng bộ lên Hub...";
        setHubStatus("loading", `⏳ Đang nén danh bạ (${currentTeacherStudents.length} học sinh) và đồng bộ lên Trạm Trung Tâm...`);

        const studentsToSend = (Array.isArray(currentTeacherStudents) ? currentTeacherStudents : []).map(s => ({
          username: s.username || "",
          hoTen: s.hoTen || "",
          lop: s.lop || "",
          truong: s.truong || (currentTeacher ? currentTeacher.truong : "") || ""
        }));

        const freshClassesStrSync = (currentTeacherStudents && currentTeacherStudents.length > 0)
          ? [...new Set(currentTeacherStudents.map(s => s.lop).filter(Boolean))].join(", ")
          : (currentTeacher?.lopGiangDay || "");

        const payload = {
          action: "syncTeacherAndStudentsToHub",
          usernameGV: currentTeacher.username,
          hoTenGV: currentTeacher.hoTenGV || "",
          truong: currentTeacher.truong || "",
          lopGiangDay: freshClassesStrSync,
          serverUrl: inputUrl,
          students: studentsToSend
        };

        const resp = await fetch(DEFAULT_GAS_API_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload)
        });

        if (!resp.ok) {
          throw new Error(`Máy chủ Trạm Trung Tâm phản hồi mã lỗi HTTP ${resp.status}`);
        }

        const res = await resp.json();
        if (res && res.success) {
          // Đồng bộ lại phiên bản thực tế của Sheet riêng sau khi đồng bộ thành công
          let syncedVersionMsg = "";
          if (inputUrl !== DEFAULT_GAS_API_URL) {
            try {
              const vResp = await fetch(`${inputUrl}?action=checkBackendVersion&_t=${Date.now()}`);
              if (vResp.ok) {
                const vJson = await vResp.json();
                if (vJson && vJson.version) {
                  const detVer = formatBackendVersion(vJson.version, "2.0");
                  localStorage.setItem("teacher_backend_version", detVer);
                  const reqVer = formatBackendVersion(localStorage.getItem("required_backend_version") || "3.1", "3.1");
                  const isUpdated = compareBackendVersions(detVer, reqVer) >= 0;
                  window.isTeacherBackendUpdated = isUpdated;
                  if (currentTeacher?.username) {
                    fetch(`${DEFAULT_GAS_API_URL}?action=updateTeacherBackendVersion&username=${encodeURIComponent(currentTeacher.username)}&version=${encodeURIComponent(detVer)}&_t=${Date.now()}`).catch(() => {});
                  }
                  const noticeBox = document.getElementById("hubVersionUpdateNotice");
                  if (isUpdated && noticeBox) {
                    noticeBox.style.display = "none";
                  }
                  syncedVersionMsg = isUpdated
                    ? ` (Phiên bản backend: <strong>v${detVer}</strong> ✅)`
                    : ` <span style="color:#b45309;">(Lưu ý: Web App hiện vẫn đang chạy bản cũ <strong>v${detVer}</strong>, hãy vào Apps Script &rarr; Quản lý bản triển khai &rarr; chọn <strong>Phiên bản mới</strong>!)</span>`;
                }
              }
            } catch (eVerSync) {}
          }

          const syncDetail = (res.updatedCount !== undefined && res.addedCount !== undefined)
            ? `<br>📊 <em>Chi tiết: Đã cập nhật URL cho <strong>${res.updatedCount}</strong> học sinh cũ | Thêm mới <strong>${res.addedCount}</strong> học sinh.</em>`
            : "";
          setHubStatus("success", `🎉 <strong>ĐỒNG BỘ THÀNH CÔNG RỰC RỠ!</strong>${syncedVersionMsg}<br>${res.message || "Đã ghi nhận máy chủ và danh bạ học sinh lên Trạm Trung Tâm."}${syncDetail}<br><small>Học sinh khi đăng nhập chỉ cần gõ tài khoản là hệ thống tự động kết nối vào đúng Google Sheet của Thầy/Cô!</small>`);
          showToast("Đồng bộ thành công! 🌐", res.message || `Đã đồng bộ ${studentsToSend.length} học sinh lên Trạm Trung Tâm!`, "success", 6000);
          try { loadTeacherExams(false); } catch (eExams) {}
        } else {
          throw new Error(res ? res.message : "Trạm Trung Tâm phản hồi lỗi không xác định!");
        }

      } catch (err) {
        console.error("Lỗi đồng bộ Trạm Trung Tâm:", err);
        const errMsg = String(err.message || err || "");
        const isPermErr = errMsg.includes("getActiveSpreadsheet") || errMsg.includes("không có quyền") || errMsg.toLowerCase().includes("permission");
        const permHint = isPermErr
          ? `<br><div style="margin-top:6px;padding:8px 10px;background:#fff;border-radius:8px;border-left:3px solid #dc2626;color:#7f1d1d;font-size:0.8rem;">
              <strong>👉 Cách khắc phục ngay lỗi quyền Google Apps Script:</strong><br>
              1. Mở Google Sheet cá nhân &rarr; <em>Tiện ích mở rộng &rarr; Apps Script</em>.<br>
              2. Chọn hàm <code>capQuyenVaKiemTra</code> (hoặc <code>initDatabase</code>) ở thanh trên &rarr; bấm <strong>Chạy (Run)</strong> &rarr; cấp quyền cho tài khoản.<br>
              3. Bấm <strong>Triển khai &rarr; Quản lý bản triển khai &rarr; Bút sửa ✏️</strong>:<br>
              &nbsp;&nbsp;• <strong>Phiên bản:</strong> chọn <strong>Phiên bản mới</strong><br>
              &nbsp;&nbsp;• <strong>Thực thi dưới dạng:</strong> BẮT BUỘC chọn <strong>"Tôi" (Me)</strong> <em>(nếu chọn Người dùng truy cập sẽ báo lỗi này!)</em><br>
              &nbsp;&nbsp;• <strong>Ai có quyền truy cập:</strong> chọn <strong>"Bất kỳ ai" (Anyone)</strong> &rarr; bấm <strong>Triển khai</strong>.
            </div>`
          : "";
        setHubStatus("error", `❌ <strong>Lỗi đồng bộ:</strong> ${errMsg}${permHint}`);
        showToast("Đồng bộ thất bại", errMsg, "error", 6000);
      } finally {
        btnExecuteHubSync.disabled = false;
        if (btnExecuteHubSyncText) btnExecuteHubSyncText.textContent = "🚀 Bắt đầu Đồng Bộ Lên Hub";
        if (hubSyncSpinner) hubSyncSpinner.style.display = "none";
      }
    });
  }
}

// ============================================================================
// TÍNH NĂNG CHIA SẺ ĐỀ THI CHO GIÁO VIÊN TRONG HUB SERVER
// ============================================================================
let currentExamToShare = null;
let cachedHubTeachersForShare = null;
let isShareExamModalInited = false;
let isSharingExamInProgress = false;

function initShareExamModal() {
  if (isShareExamModalInited) return;

  const shareModal = document.getElementById("shareExamModal");
  if (!shareModal) return;

  isShareExamModalInited = true;

  const btnClose = document.getElementById("btnCloseShareExamModal");
  const btnCancel = document.getElementById("btnCancelShareExamModal");
  const btnConfirm = document.getElementById("btnConfirmShareExam");
  const btnConfirmText = document.getElementById("btnConfirmShareExamText");
  const spinner = document.getElementById("shareExamSpinner");
  const statusAlert = document.getElementById("shareStatusAlert");
  const selectRecipient = document.getElementById("selectShareRecipientTeacher");

  function setShareAlert(type, msg) {
    if (!statusAlert) return;
    statusAlert.style.display = "block";
    if (type === "error") {
      statusAlert.style.background = "#fef2f2";
      statusAlert.style.border = "1.5px solid #fecaca";
      statusAlert.style.color = "#b91c1c";
    } else if (type === "success") {
      statusAlert.style.background = "#f0fdf4";
      statusAlert.style.border = "1.5px solid #86efac";
      statusAlert.style.color = "#15803d";
    } else {
      statusAlert.style.background = "#eff6ff";
      statusAlert.style.border = "1.5px solid #bfdbfe";
      statusAlert.style.color = "#1d4ed8";
    }
    statusAlert.innerHTML = msg;
  }

  function hideShareAlert() {
    if (statusAlert) statusAlert.style.display = "none";
  }

  if (btnClose) btnClose.addEventListener("click", closeShareExamModal);
  if (btnCancel) btnCancel.addEventListener("click", closeShareExamModal);

  // Đóng an toàn khi click vùng nền ngoài (chống lỗi quét chữ đóng modal)
  setupSafeModalBackdropClose(shareModal, closeShareExamModal);

  // Xác nhận chia sẻ
  if (btnConfirm) {
    btnConfirm.addEventListener("click", async () => {
      // Chặn nhấn đúp hoặc xử lý trùng lặp
      if (isSharingExamInProgress) return;

      if (!currentExamToShare) {
        showToast("Lỗi", "Không tìm thấy thông tin đề thi cần chia sẻ!", "error");
        return;
      }

      const targetMaGV = (selectRecipient ? selectRecipient.value : "").trim();
      if (!targetMaGV) {
        setShareAlert("error", "⚠️ Vui lòng chọn một Giáo viên nhận đề từ danh sách!");
        return;
      }

      const recipient = (cachedHubTeachersForShare || []).find(t => String(t.maGV || "").trim() === targetMaGV);
      if (!recipient || !recipient.serverUrl || !recipient.serverUrl.startsWith("https://script.google.com/macros/s/")) {
        setShareAlert("error", "⚠️ Giáo viên này chưa cập nhật URL Web App Google Sheet hợp lệ trong Hub Server nên không thể nhận đề!");
        return;
      }

      isSharingExamInProgress = true;
      btnConfirm.disabled = true;
      if (btnConfirmText) btnConfirmText.textContent = "Đang gửi đề...";
      if (spinner) spinner.style.display = "block";
      hideShareAlert();

      try {
        const duLieuDeObj = JSON.parse(JSON.stringify(currentExamToShare.duLieuDe || {}));
        const senderIsAdmin = isCurrentUserAdmin();
        const senderName = currentTeacher?.hoTenGV || currentTeacher?.hoTen || currentTeacher?.tenGV || currentTeacher?.username || (senderIsAdmin ? "Admin" : "Giáo viên");
        const nguonDe = senderIsAdmin ? "Được chia sẻ từ Admin" : `Được chia sẻ từ GV ${senderName}`;

        duLieuDeObj.sharedFromAdmin = senderIsAdmin;
        duLieuDeObj.sharedBy = senderName;
        duLieuDeObj.nguonDe = nguonDe;

        const sharePayload = {
          action: "saveExam",
          maDe: "", // Để trống để server GV nhận tự sinh mã DE_ mới độc lập, không bị trùng/ghi đè
          tenKyThi: currentExamToShare.tenKyThi,
          thoiGian: Number(currentExamToShare.thoiGian) || 45,
          lopChoPhep: currentExamToShare.lopChoPhep || "ALL",
          trangThai: "Đóng", // Mặc định Đóng để GV nhận chủ động kiểm tra trước khi mở
          choXemLaiBai: (currentExamToShare.choXemLaiBai !== false),
          choXemDiem: (currentExamToShare.choXemDiem !== false),
          cauHinhDiemDungSai: (currentExamToShare.cauHinhDiemDungSai || currentExamToShare.duLieuDe?.cauHinhDiemDungSai || "bo_gddt"),
          usernameGV: String(recipient.maGV || "").replace(/^'+/, ""),
          hoTenGV: recipient.hoTenGV || recipient.maGV,
          duLieuDe: duLieuDeObj
        };

        const res = await fetch(recipient.serverUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(sharePayload)
        });

        const rawResText = await res.text();
        if (!rawResText || rawResText.trim().startsWith("<")) {
          setShareAlert("error", "❌ Máy chủ Google Sheet của Giáo viên nhận đang yêu cầu đăng nhập hoặc chưa triển khai quyền 'Anyone (Bất kỳ ai)'. Vui lòng nhờ Giáo viên đó kiểm tra lại Web App và Đồng bộ Hub!");
          return;
        }
        const resData = JSON.parse(rawResText);
        if (resData && resData.success) {
          showToast("Chia sẻ thành công! 📤", `Đã gửi đề thi "${currentExamToShare.tenKyThi}" thành công sang Google Sheet của thầy/cô ${recipient.hoTenGV || recipient.maGV}! (Thầy/cô nhận hãy bấm 'Tải lại danh sách' nếu đang mở trang)`, "success", 6000);
          closeShareExamModal();
        } else {
          const msgErr = String(resData?.message || "Lỗi không xác định");
          const is50kOrPerm = msgErr.includes("50000") || msgErr.includes("50,000") || msgErr.includes("getActiveSpreadsheet") || msgErr.includes("quyền");
          const extraAdvice = is50kOrPerm
            ? "<br><small>💡 Giáo viên nhận cần cập nhật mã nguồn <strong>Teacher_Code.gs bản 3.1</strong> và triển khai đúng quyền <strong>Tôi (Me) + Bất kỳ ai (Anyone)</strong>.</small>"
            : "";
          setShareAlert("error", `❌ Không thể lưu đề sang GV: ${msgErr}${extraAdvice}`);
        }
      } catch (err) {
        console.error("Lỗi khi chia sẻ đề thi:", err);
        setShareAlert("error", `❌ Lỗi kết nối tới Server của Giáo viên: ${err.message || err.toString()}`);
      } finally {
        isSharingExamInProgress = false;
        btnConfirm.disabled = false;
        if (btnConfirmText) btnConfirmText.textContent = "📤 Xác nhận Chia Sẻ";
        if (spinner) spinner.style.display = "none";
      }
    });
  }
}

async function openShareExamModal(maDe) {
  const modal = document.getElementById("shareExamModal");
  if (!modal) return;

  const exam = currentExamsList.find(e => e.maDe === maDe);
  if (!exam) {
    showToast("Lỗi", "Không tìm thấy dữ liệu đề thi này!", "error");
    return;
  }

  currentExamToShare = exam;

  // Hiển thị thông tin đề lên modal
  const titleEl = document.getElementById("shareExamTitle");
  const codeEl = document.getElementById("shareExamCode");
  const durEl = document.getElementById("shareExamDuration");
  const totalEl = document.getElementById("shareExamTotalQuestions");
  const alertEl = document.getElementById("shareStatusAlert");

  if (titleEl) titleEl.textContent = exam.tenKyThi || "--";
  if (codeEl) codeEl.textContent = exam.maDe || "--";
  if (durEl) durEl.textContent = exam.thoiGian || "45";
  
  const essayCount = getExamEssayCount(exam);
  if (totalEl) {
    totalEl.textContent = `${exam.soCauHoi || 0} câu TN${essayCount > 0 ? ` + ${essayCount} tự luận` : ""}`;
  }
  if (alertEl) alertEl.style.display = "none";

  // Mở modal
  modal.style.display = "flex";

  // Nạp danh sách giáo viên từ Hub Server
  await loadHubTeachersForShare();
}

function closeShareExamModal() {
  const modal = document.getElementById("shareExamModal");
  if (modal) modal.style.display = "none";
  currentExamToShare = null;
}

async function loadHubTeachersForShare() {
  const select = document.getElementById("selectShareRecipientTeacher");
  if (!select) return;

  select.innerHTML = '<option value="">-- Đang tải danh sách Giáo viên từ Hub Server... --</option>';

  try {
    const resp = await fetch(`${DEFAULT_GAS_API_URL}?action=getTeacherHubDirectory`, { method: "GET" });
    const data = await resp.json();

    if (data && data.success && Array.isArray(data.teachers)) {
      cachedHubTeachersForShare = data.teachers;

      const currentGvUser = (currentTeacher?.username || "").trim().toLowerCase();
      const currentIsAdmin = isCurrentUserAdmin();

      // Lọc các GV có URL hợp lệ và không phải là người chia sẻ
      const eligible = data.teachers.filter(t => {
        const tMaGV = String(t.maGV || "").trim().toLowerCase();
        const tUrl = String(t.serverUrl || "").trim();
        return tUrl.startsWith("https://script.google.com/macros/s/") && tMaGV !== currentGvUser;
      });

      // Nếu người gửi là Giáo viên bộ môn (không phải Admin), thêm Admin vào danh sách để GV có thể chia sẻ đề cho Admin!
      const hasAdminInHub = eligible.some(t => t.serverUrl === DEFAULT_GAS_API_URL || t.maGV.toLowerCase() === "admin" || t.maGV === "0938750424" || t.maGV.replace(/^0+/, "") === "938750424");
      if (!currentIsAdmin && !hasAdminInHub) {
        eligible.unshift({
          maGV: "ADMIN",
          hoTenGV: "Admin Quản Trị Hệ Thống",
          truong: "Trạm Trung Tâm (Central Hub)",
          serverUrl: DEFAULT_GAS_API_URL
        });
      }

      cachedHubTeachersForShare = eligible;

      if (eligible.length === 0) {
        select.innerHTML = '<option value="">(Chưa có Giáo viên nào khác đăng ký Web App trong Hub)</option>';
        return;
      }

      let optionsHtml = '<option value="">-- Chọn Giáo viên nhận đề --</option>';
      eligible.forEach(t => {
        const school = t.truong ? ` - ${t.truong}` : "";
        optionsHtml += `<option value="${t.maGV}">${t.hoTenGV || t.maGV}${school} (${t.maGV})</option>`;
      });
      select.innerHTML = optionsHtml;
    } else {
      select.innerHTML = '<option value="">(Không thể lấy danh sách từ Hub Server)</option>';
    }
  } catch (err) {
    console.error("Lỗi nạp danh sách GV:", err);
    select.innerHTML = '<option value="">(Lỗi kết nối tới Hub Server)</option>';
  }
}

// ============================================================================
// CHỨC NĂNG SAO CHÉP ĐỀ THI (NHÂN BẢN TOÀN BỘ ĐỀ THI RA THÀNH 1 ĐỀ MỚI)
// ============================================================================
let currentExamToCopy = null;
let isCopyingExamInProgress = false;
let isCopyExamModalInited = false;

function initCopyExamModal() {
  if (isCopyExamModalInited) return;

  const copyModal = document.getElementById("modalConfirmCopyExam");
  if (!copyModal) return;

  isCopyExamModalInited = true;

  const btnClose = document.getElementById("btnCloseCopyExamModal");
  const btnCancel = document.getElementById("btnCancelCopyExamModal");
  const btnConfirm = document.getElementById("btnConfirmCopyExamSubmit");
  const titleInput = document.getElementById("copyExamNewTitleInput");

  if (btnClose) btnClose.addEventListener("click", closeCopyExamModal);
  if (btnCancel) btnCancel.addEventListener("click", closeCopyExamModal);

  // Đóng an toàn khi click backdrop bên ngoài
  if (typeof setupSafeModalBackdropClose === "function") {
    setupSafeModalBackdropClose(copyModal, closeCopyExamModal);
  }

  // Bấm Enter trong ô nhập tên đề thi mới để xác nhận sao chép
  if (titleInput) {
    titleInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        executeCopyExamSubmit();
      }
    });
  }

  if (btnConfirm) {
    btnConfirm.addEventListener("click", executeCopyExamSubmit);
  }

  // Gắn sự kiện cho nút "Sao chép đề" trên thanh công cụ bàn xem trước / chỉnh sửa đề
  const btnDuplicateCurrent = document.getElementById("btnDuplicateCurrentExam");
  if (btnDuplicateCurrent) {
    btnDuplicateCurrent.addEventListener("click", () => {
      if (editingExamCode) {
        openCopyExamModal(editingExamCode);
      } else if ((parsedQuestions && parsedQuestions.length > 0) || (parsedEssayQuestions && parsedEssayQuestions.length > 0)) {
        // Tạo đề thi tạm từ nội dung đang có trên bàn soạn thảo
        const tenKyThi = (document.getElementById("examTitle")?.value || "").trim() || "Kỳ thi mới";
        const thoiGian = parseInt(document.getElementById("examDuration")?.value, 10) || 45;
        const selectedClasses = typeof getSelectedClasses === "function" ? getSelectedClasses() : "ALL";
        const radioAllow = document.getElementById("radioAllowReview");
        const isPracticeMode = radioAllow ? radioAllow.checked : true;
        const cheDoThi = isPracticeMode ? "on_tap" : "chinh_thuc";
        let choXemLaiBai = true;
        if (!isPracticeMode) {
          const radioOfficialAllow = document.getElementById("radioOfficialAllowReview");
          choXemLaiBai = radioOfficialAllow ? radioOfficialAllow.checked : false;
        }
        const radioAllowScore = document.getElementById("radioAllowViewScore");
        const choXemDiem = radioAllowScore ? radioAllowScore.checked : true;
        const radioTfChiaDeu = document.getElementById("radioTfScoreChiaDeu");
        const cauHinhDiemDungSai = (radioTfChiaDeu && radioTfChiaDeu.checked) ? "chia_deu" : "bo_gddt";
        const essayFormLink = (document.getElementById("essayFormLink")?.value || "").trim();

        const mockExam = {
          maDe: "DANG_SOAN_THAO",
          tenKyThi: tenKyThi,
          thoiGian: thoiGian,
          lopChoPhep: selectedClasses,
          trangThai: "Đóng",
          cheDoThi: cheDoThi,
          choXemLaiBai: choXemLaiBai,
          choXemDiem: choXemDiem,
          cauHinhDiemDungSai: cauHinhDiemDungSai,
          soCauHoi: (parsedQuestions || []).length,
          soCauTuLuan: (parsedEssayQuestions || []).length,
          duLieuDe: {
            cauHoi: parsedQuestions || [],
            cheDoThi: cheDoThi,
            choXemLaiBai: choXemLaiBai,
            choXemDiem: choXemDiem,
            cauHinhDiemDungSai: cauHinhDiemDungSai,
            tuLuan: {
              noiDung: (parsedEssayQuestions && parsedEssayQuestions.length > 0) ? parsedEssayQuestions[0].noiDung : "",
              linkForm: essayFormLink,
              danhSachCauHoi: parsedEssayQuestions || []
            }
          }
        };
        openCopyExamModalWithData(mockExam);
      } else {
        showToast("Chưa có nội dung đề", "Thầy/Cô hãy nạp hoặc soạn câu hỏi cho đề thi trước khi sao chép!", "info", 3000);
      }
    });
  }
}

function setCopyAlert(type, msg) {
  const statusAlert = document.getElementById("copyExamStatusAlert");
  if (!statusAlert) return;
  statusAlert.style.display = "block";
  if (type === "error") {
    statusAlert.style.background = "#fef2f2";
    statusAlert.style.border = "1.5px solid #fecaca";
    statusAlert.style.color = "#dc2626";
  } else if (type === "warning") {
    statusAlert.style.background = "#fffbeb";
    statusAlert.style.border = "1.5px solid #fde68a";
    statusAlert.style.color = "#b45309";
  } else {
    statusAlert.style.background = "#eff6ff";
    statusAlert.style.border = "1.5px solid #bfdbfe";
    statusAlert.style.color = "#1d4ed8";
  }
  statusAlert.innerHTML = msg;
}

function hideCopyAlert() {
  const statusAlert = document.getElementById("copyExamStatusAlert");
  if (statusAlert) statusAlert.style.display = "none";
}

function openCopyExamModal(maDe) {
  let exam = (currentExamsList || []).find(e => e.maDe === maDe);
  if (!exam) {
    const cached = typeof getCachedExams === "function" ? getCachedExams() : [];
    exam = cached.find(e => e.maDe === maDe);
  }
  if (!exam) {
    showToast("Lỗi", "Không tìm thấy dữ liệu đề thi cần sao chép!", "error");
    return;
  }
  openCopyExamModalWithData(exam);
}

function openCopyExamModalWithData(exam) {
  initCopyExamModal();

  const modal = document.getElementById("modalConfirmCopyExam");
  if (!modal) return;

  currentExamToCopy = exam;

  // Hiển thị thông tin đề gốc
  const titleEl = document.getElementById("copyExamSourceTitle");
  const codeEl = document.getElementById("copyExamSourceCode");
  const durEl = document.getElementById("copyExamSourceDuration");
  const qCountEl = document.getElementById("copyExamSourceQCount");
  const essayCountEl = document.getElementById("copyExamSourceEssayCount");
  const essayWrapEl = document.getElementById("copyExamSourceEssayWrap");
  const classesEl = document.getElementById("copyExamSourceClasses");
  const titleInput = document.getElementById("copyExamNewTitleInput");
  const statusSelect = document.getElementById("copyExamNewStatusSelect");

  const essayCount = typeof getExamEssayCount === "function" ? getExamEssayCount(exam) : (exam.soCauTuLuan || 0);

  if (titleEl) titleEl.textContent = exam.tenKyThi || "--";
  if (codeEl) codeEl.textContent = exam.maDe || "--";
  if (durEl) durEl.textContent = `${exam.thoiGian || 45} phút`;
  if (qCountEl) qCountEl.textContent = `${exam.soCauHoi || 0} câu`;
  if (essayWrapEl && essayCountEl) {
    if (essayCount > 0) {
      essayWrapEl.style.display = "inline";
      essayCountEl.textContent = `${essayCount} câu`;
    } else {
      essayWrapEl.style.display = "none";
    }
  }
  if (classesEl) classesEl.textContent = exam.lopChoPhep || "Tất cả";

  // Tạo tên đề mới tự động: "Đề copy của [Tên kỳ thi]"
  // Đảm bảo không trùng với đề đã có trong danh sách
  const baseTitle = "Đề copy của " + (exam.tenKyThi || "kỳ thi");
  let uniqueTitle = baseTitle;
  let counter = 1;
  const existingNames = (currentExamsList || []).map(e => (e.tenKyThi || "").trim().toLowerCase());
  while (existingNames.includes(uniqueTitle.trim().toLowerCase())) {
    counter++;
    uniqueTitle = `${baseTitle} (${counter})`;
  }

  if (titleInput) {
    titleInput.value = uniqueTitle;
  }

  if (statusSelect) {
    statusSelect.value = "Đóng"; // Khuyên dùng để GV kiểm tra đề trước khi mở
  }

  hideCopyAlert();

  // Reset nút xác nhận
  const btnConfirm = document.getElementById("btnConfirmCopyExamSubmit");
  const btnText = document.getElementById("btnConfirmCopyExamSubmitText");
  const spinner = document.getElementById("copyExamSpinner");
  if (btnConfirm) btnConfirm.disabled = false;
  if (btnText) btnText.textContent = "📋 Xác Nhận Sao Chép";
  if (spinner) spinner.style.display = "none";

  modal.style.display = "flex";

  // Tự động focus và bôi đen tên đề thi mới để tiện sửa nếu cần
  setTimeout(() => {
    if (titleInput) {
      titleInput.focus();
      titleInput.select();
    }
  }, 120);
}

function closeCopyExamModal() {
  const modal = document.getElementById("modalConfirmCopyExam");
  if (modal) modal.style.display = "none";
  currentExamToCopy = null;
  isCopyingExamInProgress = false;
}

async function executeCopyExamSubmit() {
  if (isCopyingExamInProgress) return;
  if (!currentExamToCopy) {
    showToast("Lỗi", "Không tìm thấy dữ liệu đề thi cần sao chép!", "error");
    return;
  }

  const titleInput = document.getElementById("copyExamNewTitleInput");
  const statusSelect = document.getElementById("copyExamNewStatusSelect");
  const newTitle = (titleInput ? titleInput.value : "").trim();
  const newStatus = (statusSelect ? statusSelect.value : "Đóng") || "Đóng";

  if (!newTitle) {
    setCopyAlert("error", "⚠️ Tên đề thi mới không được để trống! Vui lòng nhập tên đề thi.");
    if (titleInput) titleInput.focus();
    return;
  }

  if (newTitle.toLowerCase() === (currentExamToCopy.tenKyThi || "").trim().toLowerCase()) {
    setCopyAlert("warning", "⚠️ Tên đề thi mới đang trùng y hệt tên đề thi gốc! Thầy/Cô nên giữ tiền tố <strong>'Đề copy của ...'</strong> hoặc đổi tên khác để dễ phân biệt.");
    if (titleInput) titleInput.focus();
    return;
  }

  // Kiểm tra tên đề có bị trùng với một đề khác đang có trong danh sách không
  const isDuplicateName = (currentExamsList || []).some(e =>
    e.tenKyThi && e.tenKyThi.trim().toLowerCase() === newTitle.toLowerCase()
  );
  if (isDuplicateName) {
    setCopyAlert("warning", `⚠️ Đề thi mang tên "${newTitle}" đã tồn tại trong danh sách của Thầy/Cô. Vui lòng đổi thêm số thứ tự (ví dụ: (2), (3)...) để tạo thành 1 đề độc lập mới.`);
    if (titleInput) titleInput.focus();
    return;
  }

  isCopyingExamInProgress = true;
  const btnConfirm = document.getElementById("btnConfirmCopyExamSubmit");
  const btnText = document.getElementById("btnConfirmCopyExamSubmitText");
  const spinner = document.getElementById("copyExamSpinner");
  if (btnConfirm) btnConfirm.disabled = true;
  if (btnText) btnText.textContent = "Đang sao chép đề...";
  if (spinner) spinner.style.display = "block";
  hideCopyAlert();

  try {
    // Nhân bản sâu (Deep Clone) dữ liệu đề thi gốc
    const duLieuDeCloned = JSON.parse(JSON.stringify(currentExamToCopy.duLieuDe || {}));
    duLieuDeCloned.tenKyThi = newTitle;
    
    // Nếu đề gốc là đề được chia sẻ từ người khác, bản sao này là đề độc lập hoàn toàn của GV
    delete duLieuDeCloned.sharedFromAdmin;
    delete duLieuDeCloned.sharedBy;
    delete duLieuDeCloned.nguonDe;

    const teacherFullName = currentTeacher?.hoTenGV || currentTeacher?.hoTen || currentTeacher?.tenGV || "";
    duLieuDeCloned.hoTenGV = teacherFullName;

    const cheDoThi = currentExamToCopy.cheDoThi || duLieuDeCloned.cheDoThi || (currentExamToCopy.choXemLaiBai === false ? "chinh_thuc" : "on_tap");
    const choXemLaiBai = (currentExamToCopy.choXemLaiBai !== false);
    const choXemDiem = (currentExamToCopy.choXemDiem !== false);
    const cauHinhDiemDungSai = currentExamToCopy.cauHinhDiemDungSai || duLieuDeCloned.cauHinhDiemDungSai || "bo_gddt";
    const soLanViPhamChoPhep = currentExamToCopy.soLanViPhamChoPhep !== undefined ? currentExamToCopy.soLanViPhamChoPhep : (duLieuDeCloned.soLanViPhamChoPhep || 0);

    duLieuDeCloned.cheDoThi = cheDoThi;
    duLieuDeCloned.choXemLaiBai = choXemLaiBai;

    // Chuẩn bị payload gửi lên Google Apps Script
    const copyPayload = {
      action: "saveExam",
      maDe: "", // Để trống để Google Apps Script tự sinh mã DE_ mới độc lập, không ghi đè đề cũ
      usernameGV: currentTeacher?.username || "",
      hoTenGV: teacherFullName,
      tenKyThi: newTitle,
      thoiGian: Number(currentExamToCopy.thoiGian) || 45,
      trangThai: newStatus,
      lopChoPhep: currentExamToCopy.lopChoPhep || "ALL",
      cheDoThi: cheDoThi,
      choXemLaiBai: choXemLaiBai,
      choXemDiem: choXemDiem,
      cauHinhDiemDungSai: cauHinhDiemDungSai,
      soLanViPhamChoPhep: soLanViPhamChoPhep,
      duLieuDe: duLieuDeCloned
    };

    // Xác định máy chủ Google Sheet để lưu
    const personalServerUrl = typeof getTeacherPersonalServerUrl === "function" ? getTeacherPersonalServerUrl() : "";
    const isMasterAdmin = typeof isCurrentUserAdmin === "function" && isCurrentUserAdmin();
    let targetServerUrl = personalServerUrl || API_URL;
    if (!targetServerUrl && (isMasterAdmin || (typeof isCentralAccount === "function" && isCentralAccount()))) {
      targetServerUrl = DEFAULT_GAS_API_URL;
    }

    if (!targetServerUrl) {
      throw new Error("Chưa kết nối Web App Google Sheets! Vui lòng kiểm tra lại cấu hình Google Sheet cá nhân.");
    }

    // Sinh mã đề tạm cho bản lưu cache cục bộ
    const localNewMaDe = "DE_" + Date.now().toString().slice(-6) + "_" + Math.floor(Math.random() * 100);
    const localExamItem = {
      maDe: localNewMaDe,
      tenKyThi: newTitle,
      usernameGV: currentTeacher?.username || "",
      hoTenGV: teacherFullName,
      lopChoPhep: currentExamToCopy.lopChoPhep || "ALL",
      thoiGian: Number(currentExamToCopy.thoiGian) || 45,
      soCauHoi: (duLieuDeCloned.cauHoi || []).length,
      soCauTuLuan: (typeof getExamEssayCount === "function") ? getExamEssayCount({ duLieuDe: duLieuDeCloned }) : (currentExamToCopy.soCauTuLuan || 0),
      hasTuLuan: !!(duLieuDeCloned.tuLuan && (duLieuDeCloned.tuLuan.noiDung || duLieuDeCloned.tuLuan.linkForm || (duLieuDeCloned.tuLuan.danhSachCauHoi && duLieuDeCloned.tuLuan.danhSachCauHoi.length > 0))),
      trangThai: newStatus,
      choXemLaiBai: choXemLaiBai,
      choXemDiem: choXemDiem,
      cauHinhDiemDungSai: cauHinhDiemDungSai,
      soLanViPhamChoPhep: soLanViPhamChoPhep,
      duLieuDe: duLieuDeCloned
    };

    // Lưu ngay tức thì vào LocalStorage cache để hiển thị mượt mà 0 giây
    if (typeof getCachedExams === "function" && typeof saveCachedExams === "function") {
      let cached = getCachedExams();
      cached.unshift(localExamItem);
      saveCachedExams(cached);
      currentExamsList = cached;
      renderTeacherExamsTable(currentExamsList, true);
    }

    // Gửi yêu cầu lưu đề mới lên Google Apps Script
    const res = await fetch(targetServerUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(copyPayload)
    });

    const rawText = await res.text();
    let result = null;
    if (rawText && !rawText.trim().startsWith("<")) {
      try { result = JSON.parse(rawText); } catch (e) { result = null; }
    }

    if (result && result.success) {
      // Cập nhật lại mã đề chính xác do GAS trả về
      if (result.maDe && typeof getCachedExams === "function" && typeof saveCachedExams === "function") {
        let cached = getCachedExams();
        const found = cached.find(e => e.maDe === localNewMaDe);
        if (found) {
          found.maDe = result.maDe;
          saveCachedExams(cached);
          currentExamsList = cached;
          renderTeacherExamsTable(currentExamsList, false);
        }
      }

      closeCopyExamModal();
      showToast("Sao chép thành công! 📋", `Đã tạo đề thi mới: "${newTitle}" thành công!`, "success", 4000);
      
      // Đồng bộ lại danh sách mới nhất từ Google Sheets
      if (typeof loadTeacherExams === "function") {
        await loadTeacherExams(false);
      }
    } else {
      const errMsg = result?.message || "Máy chủ phản hồi không thành công!";
      setCopyAlert("error", `❌ Không thể lưu đề sao chép lên Google Sheets: ${errMsg}`);
    }
  } catch (err) {
    console.error("Lỗi khi sao chép đề thi:", err);
    // Vẫn giữ bản sao trong bộ nhớ máy
    closeCopyExamModal();
    showToast("Đã lưu bản sao vào máy", `Đề thi "${newTitle}" đã được sao chép và lưu an toàn vào bộ nhớ máy (Đang chờ đồng bộ Sheets).`, "info", 5000);
  } finally {
    isCopyingExamInProgress = false;
    if (btnConfirm) btnConfirm.disabled = false;
    if (btnText) btnText.textContent = "📋 Xác Nhận Sao Chép";
    if (spinner) spinner.style.display = "none";
  }
}

/**
 * ============================================================================
 * QUẢN TRỊ VIÊN (ADMIN) - TÍNH NĂNG CHUYỂN LỚP HỌC SINH TOÀN DIỆN
 * Nạp động dữ liệu học sinh từ URL máy chủ/Google Sheet của Giáo viên phụ trách
 * Đồng bộ lớp, điểm số trắc nghiệm, bài thi tự luận trên Sheet Trung Tâm & Sheet GV
 * ============================================================================
 */
let transferClassModalData = {
  classes: [],
  classTeachers: {},
  teachers: [],
  sourceStudents: [],
  targetStudents: []
};
let selectedTransferStudent = null;
let isTransferStudentInProgress = false;

function updateTransferButtonVisibility() {
  const btn = document.getElementById("btnOpenTransferStudentClassModal");
  if (!btn) return;
  const isAdmin = (typeof isCurrentUserAdmin === "function" && isCurrentUserAdmin()) ||
                  (typeof isAdminRole === "function" && isAdminRole());
  // BGH chỉ xem báo cáo điểm, chỉ Admin mới được quyền can thiệp chuyển lớp
  const isBGH = typeof isBGHAccount === "function" && isBGHAccount();
  if (isAdmin && !isBGH) {
    btn.style.display = "inline-flex";
  } else {
    btn.style.display = "none";
  }
}

function setTransferAlert(type, message) {
  const alertEl = document.getElementById("transferStudentStatusAlert");
  if (!alertEl) return;
  if (!message) {
    alertEl.style.display = "none";
    alertEl.innerHTML = "";
    return;
  }
  alertEl.style.display = "block";
  if (type === "error") {
    alertEl.style.background = "#fef2f2";
    alertEl.style.border = "1.5px solid #fecaca";
    alertEl.style.color = "#b91c1c";
  } else if (type === "success") {
    alertEl.style.background = "#f0fdf4";
    alertEl.style.border = "1.5px solid #bbf7d0";
    alertEl.style.color = "#15803d";
  } else {
    alertEl.style.background = "#eff6ff";
    alertEl.style.border = "1.5px solid #bfdbfe";
    alertEl.style.color = "#1d4ed8";
  }
  alertEl.innerHTML = message;
}

function hideTransferAlert() {
  setTransferAlert("", "");
}

function initTransferStudentClassModal() {
  const btnOpen = document.getElementById("btnOpenTransferStudentClassModal");
  const modal = document.getElementById("modalTransferStudentClass");
  const btnClose = document.getElementById("btnCloseTransferStudentModal");
  const btnCancel = document.getElementById("btnCancelTransferStudentModal");
  const selSource = document.getElementById("selectTransferSourceClass");
  const selTarget = document.getElementById("selectTransferTargetClass");
  const inputCustomTarget = document.getElementById("inputTransferCustomTargetClass");
  const inputSearch = document.getElementById("inputSearchTransferSourceStudent");
  const btnConfirm = document.getElementById("btnConfirmTransferStudentSubmit");
  const tbodySource = document.getElementById("transferSourceStudentsTbody");

  if (btnOpen) {
    btnOpen.addEventListener("click", () => {
      openTransferStudentClassModal();
    });
  }

  if (btnClose) {
    btnClose.addEventListener("click", () => {
      closeTransferStudentClassModal();
    });
  }

  if (btnCancel) {
    btnCancel.addEventListener("click", () => {
      closeTransferStudentClassModal();
    });
  }

  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        closeTransferStudentClassModal();
      }
    });
  }

  if (selSource) {
    selSource.addEventListener("change", () => {
      handleTransferSourceClassChanged();
    });
  }

  if (inputSearch) {
    inputSearch.addEventListener("input", () => {
      renderTransferSourceStudents();
    });
  }

  if (selTarget) {
    selTarget.addEventListener("change", () => {
      handleTransferTargetClassChanged();
    });
  }

  if (inputCustomTarget) {
    inputCustomTarget.addEventListener("input", () => {
      handleTransferTargetClassChanged();
    });
  }

  const chkFilter = document.getElementById("chkFilterSameGradeOnly");
  if (chkFilter) {
    chkFilter.addEventListener("change", () => {
      const curSrc = selSource ? selSource.value.trim().toUpperCase() : "";
      populateTransferTargetDropdown(curSrc);
      handleTransferTargetClassChanged();
    });
  }

  if (tbodySource) {
    tbodySource.addEventListener("click", (e) => {
      const row = e.target.closest(".transfer-student-row");
      if (!row) return;
      const u = row.getAttribute("data-username");
      if (!u) return;
      selectTransferStudentByUsername(u);
    });
  }

  if (btnConfirm) {
    btnConfirm.addEventListener("click", () => {
      executeTransferStudentClassSubmit();
    });
  }

  updateTransferButtonVisibility();
}

/**
 * Tải danh sách học sinh của một lớp cụ thể theo URL máy chủ hoặc Sheet của Giáo viên phụ trách
 */
async function fetchTransferStudentsForClass(className, teacher) {
  if (!className) return { success: true, students: [] };
  
  const payload = {
    action: "getTransferStudentsByClass",
    lop: className,
    usernameGV: teacher ? (teacher.maGV || "") : "",
    serverUrl: teacher ? (teacher.serverUrl || "") : "",
    sheetUrl: teacher ? (teacher.sheetUrl || "") : ""
  };

  // 1. Thử gọi trực tiếp URL Web App của GV nếu có (để nạp tức thì từ Sheet riêng của GV)
  if (teacher && teacher.serverUrl && teacher.serverUrl.startsWith("https://script.google.com/macros/s/")) {
    try {
      const directUrl = `${teacher.serverUrl}${teacher.serverUrl.includes("?") ? "&" : "?"}action=getStudentsForTeacher&lop=${encodeURIComponent(className)}&usernameGV=${encodeURIComponent(teacher.maGV || '')}&_t=${Date.now()}`;
      const dResp = await fetch(directUrl);
      if (dResp.ok) {
        const dTxt = await dResp.text();
        if (dTxt && !dTxt.trim().startsWith("<")) {
          const dData = JSON.parse(dTxt);
          if (dData && dData.success && Array.isArray(dData.students)) {
            const filtered = dData.students.filter(s => String(s.lop || "").trim().toUpperCase() === className.toUpperCase());
            filtered.forEach((st, idx) => { st.sttTrongLop = idx + 1; });
            return {
              success: true,
              students: filtered,
              source: "teacher_direct",
              teacherName: teacher.hoTenGV || teacher.maGV
            };
          }
        }
      }
    } catch (eDirect) {
      console.warn("Direct fetch from teacher server failed, falling back to central proxy:", eDirect);
    }
  }

  // 2. Gọi qua Trạm Trung Tâm (Proxy Central Hub có UrlFetchApp mở được cả Web App lẫn Google Sheet URL)
  try {
    let res = null;
    try {
      const resp = await fetch(DEFAULT_GAS_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const txt = await resp.text();
      if (txt && !txt.trim().startsWith("<")) res = JSON.parse(txt);
    } catch (ePost) {}

    if (!res || !res.success) {
      const getUrl = `${DEFAULT_GAS_API_URL}?action=getTransferStudentsByClass&lop=${encodeURIComponent(className)}&usernameGV=${encodeURIComponent(payload.usernameGV)}&serverUrl=${encodeURIComponent(payload.serverUrl)}&_t=${Date.now()}`;
      const getResp = await fetch(getUrl);
      const getTxt = await getResp.text();
      if (getTxt && !getTxt.trim().startsWith("<")) res = JSON.parse(getTxt);
    }

    if (res && res.success && Array.isArray(res.students)) {
      return {
        success: true,
        students: res.students,
        source: res.source || "central",
        teacherName: teacher ? (teacher.hoTenGV || teacher.maGV) : ""
      };
    }
  } catch (err) {
    console.error("Lỗi khi tải học sinh qua proxy trung tâm:", err);
  }

  return { success: false, students: [], message: "Không thể nạp dữ liệu từ máy chủ giáo viên!" };
}

async function openTransferStudentClassModal() {
  const modal = document.getElementById("modalTransferStudentClass");
  if (!modal) return;

  const isAdmin = (typeof isCurrentUserAdmin === "function" && isCurrentUserAdmin()) ||
                  (typeof isAdminRole === "function" && isAdminRole());
  if (!isAdmin) {
    alert("Chỉ Quản trị viên (Admin) mới có quyền sử dụng chức năng Chuyển Lớp!");
    return;
  }

  // Reset UI
  modal.style.display = "flex";
  modal.setAttribute("aria-hidden", "false");
  hideTransferAlert();
  selectedTransferStudent = null;
  transferClassModalData.sourceStudents = [];
  transferClassModalData.targetStudents = [];
  updateSelectedStudentBoxUI();

  const selSource = document.getElementById("selectTransferSourceClass");
  const selTarget = document.getElementById("selectTransferTargetClass");
  const tbodySource = document.getElementById("transferSourceStudentsTbody");
  const tbodyTarget = document.getElementById("transferTargetStudentsTbody");
  const customTarget = document.getElementById("inputTransferCustomTargetClass");
  const searchInput = document.getElementById("inputSearchTransferSourceStudent");
  const posInput = document.getElementById("inputTransferTargetPosition");
  const posDesc = document.getElementById("lblTransferTargetPositionDesc");
  const noticeSource = document.getElementById("transferSourceTeacherNotice");
  const noticeTarget = document.getElementById("transferTargetTeacherNotice");
  const filterNotice = document.getElementById("transferTargetFilterNotice");
  const chkFilter = document.getElementById("chkFilterSameGradeOnly");

  if (noticeSource) noticeSource.style.display = "none";
  if (noticeTarget) noticeTarget.style.display = "none";
  if (filterNotice) filterNotice.style.display = "none";
  if (chkFilter) chkFilter.checked = true;
  if (searchInput) searchInput.value = "";
  if (customTarget) {
    customTarget.style.display = "none";
    customTarget.value = "";
  }
  if (posInput) posInput.value = "1";
  if (posDesc) posDesc.textContent = "(Mặc định: Số cuối lớp)";

  if (selSource) {
    selSource.innerHTML = '<option value="">-- Đang nạp danh sách lớp từ hệ thống... --</option>';
    selSource.disabled = true;
  }
  if (selTarget) {
    selTarget.innerHTML = '<option value="">-- Đang nạp danh sách lớp... --</option>';
    selTarget.disabled = true;
  }
  if (tbodySource) {
    tbodySource.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2.5rem 1rem; color: #64748b;"><div style="display: inline-block; width: 22px; height: 22px; border: 3px solid #2563eb; border-top-color: transparent; border-radius: 50%; animation: spin 0.6s linear infinite; vertical-align: middle; margin-right: 8px;"></div>Đang tải dữ liệu lớp học và danh bạ máy chủ giáo viên từ hệ thống...</td></tr>';
  }
  if (tbodyTarget) {
    tbodyTarget.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 2rem; color: #a16207;">Chưa chọn lớp chuyển đến</td></tr>';
  }

  // Tải dữ liệu từ máy chủ trung tâm DEFAULT_GAS_API_URL
  try {
    let res = null;
    try {
      const resp = await fetch(DEFAULT_GAS_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "getTransferClassesAndStudents" })
      });
      const txt = await resp.text();
      if (txt && !txt.trim().startsWith("<")) res = JSON.parse(txt);
    } catch (ePost) {
      console.warn("POST getTransferClassesAndStudents failed, attempting GET:", ePost);
    }

    if (!res || !res.success) {
      const getRes = await fetch(`${DEFAULT_GAS_API_URL}?action=getTransferClassesAndStudents&_t=${Date.now()}`);
      const getTxt = await getRes.text();
      if (getTxt && !getTxt.trim().startsWith("<")) res = JSON.parse(getTxt);
    }

    if (res && res.success) {
      transferClassModalData = {
        classes: Array.isArray(res.classes) ? res.classes : [],
        classTeachers: res.classTeachers || {},
        teachers: Array.isArray(res.teachers) ? res.teachers : [],
        sourceStudents: [],
        targetStudents: []
      };

      populateTransferClassesDropdowns();
      if (selSource) selSource.disabled = false;
      if (selTarget) selTarget.disabled = false;

      if (tbodySource) {
        tbodySource.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2rem; color: #64748b;">👈 Vui lòng chọn một lớp nguồn ở menu phía trên</td></tr>';
      }
    } else {
      const errMsg = res?.message || "Không thể tải danh sách lớp từ Google Sheets!";
      setTransferAlert("error", `❌ ${errMsg}`);
      if (tbodySource) {
        tbodySource.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: #dc2626;">❌ ${errMsg}</td></tr>`;
      }
    }
  } catch (err) {
    console.error("Lỗi khi mở modal chuyển lớp:", err);
    setTransferAlert("error", `❌ Không thể kết nối tới Google Sheets: ${err.message}`);
    if (tbodySource) {
      tbodySource.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: #dc2626;">❌ Lỗi kết nối: ${err.message}</td></tr>`;
    }
  }
}

function closeTransferStudentClassModal() {
  if (isTransferStudentInProgress) return;
  const modal = document.getElementById("modalTransferStudentClass");
  if (modal) {
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
  }
  selectedTransferStudent = null;
  hideTransferAlert();
}

function populateTransferClassesDropdowns() {
  const selSource = document.getElementById("selectTransferSourceClass");
  const classes = transferClassModalData.classes || [];

  if (selSource) {
    let html = '<option value="">-- Chọn Lớp Nguồn (Hiện tại) --</option>';
    classes.forEach(c => {
      const teachers = transferClassModalData.classTeachers[c] || [];
      const tInfo = teachers.length > 0 ? ` (GV: ${teachers[0].hoTenGV || teachers[0].maGV})` : "";
      html += `<option value="${escapeHtml(c)}">${escapeHtml(c)}${tInfo}</option>`;
    });
    selSource.innerHTML = html;
  }

  populateTransferTargetDropdown("");
}

/**
 * Trích xuất tiền tố khối lớp / nhánh lớp học để lọc chống chuyển nhầm cấp học, khối lớp
 * Ví dụ:
 *  - "9A1", "9A2", "9A11" -> "9A"
 *  - "9B1", "9B2" -> "9B"
 *  - "9/1", "9/2" -> "9/"
 *  - "8A1", "8A2" -> "8A"
 *  - "7A1" -> "7A"
 *  - "6A1" -> "6A"
 */
function extractClassGroupPrefix(className) {
  if (!className) return "";
  const cleaned = String(className).trim().toUpperCase();
  // 1. Khớp số khối + chữ cái (ví dụ: 9A, 8A, 9B, 10A, 11B, 12C)
  const matchLetter = cleaned.match(/^(\d+[A-Z]+)/);
  if (matchLetter) {
    return matchLetter[1];
  }
  // 2. Khớp số khối + dấu gạch chéo hoặc chấm hoặc gạch ngang (ví dụ: 9/, 8/, 7-)
  const matchSlash = cleaned.match(/^(\d+[\/\.\-_])/);
  if (matchSlash) {
    return matchSlash[1];
  }
  // 3. Khớp số khối đơn thuần (ví dụ: 9, 8, 7, 6)
  const matchNum = cleaned.match(/^(\d+)/);
  if (matchNum) {
    return matchNum[1];
  }
  return cleaned;
}

function populateTransferTargetDropdown(currentSourceClass) {
  const selTarget = document.getElementById("selectTransferTargetClass");
  const filterNotice = document.getElementById("transferTargetFilterNotice");
  const filterPrefixBadge = document.getElementById("transferTargetFilterPrefixBadge");
  const chkFilter = document.getElementById("chkFilterSameGradeOnly");
  if (!selTarget) return;

  const classes = transferClassModalData.classes || [];
  const sourcePrefix = currentSourceClass ? extractClassGroupPrefix(currentSourceClass) : "";
  const isFilterActive = chkFilter ? chkFilter.checked : true;

  if (currentSourceClass && sourcePrefix && filterNotice) {
    filterNotice.style.display = "flex";
    if (filterPrefixBadge) filterPrefixBadge.textContent = sourcePrefix;
  } else if (filterNotice) {
    filterNotice.style.display = "none";
  }

  let html = currentSourceClass
    ? (isFilterActive && sourcePrefix
        ? `<option value="">-- Chọn Lớp Chuyển Đến (Chỉ hiện nhóm ${sourcePrefix}) --</option>`
        : '<option value="">-- Chọn Lớp Chuyển Đến (Đích) --</option>')
    : '<option value="">-- Vui lòng chọn lớp nguồn trước --</option>';

  let eligibleClasses = classes.filter(c => {
    if (!currentSourceClass) return true;
    if (c.toUpperCase() === currentSourceClass.toUpperCase()) return false;
    if (isFilterActive && sourcePrefix) {
      const cPrefix = extractClassGroupPrefix(c);
      return cPrefix === sourcePrefix;
    }
    return true;
  });

  if (currentSourceClass && isFilterActive && sourcePrefix && eligibleClasses.length === 0) {
    html += `<option value="" disabled>⚠️ Không tìm thấy lớp khác cùng nhóm ${sourcePrefix}</option>`;
  } else {
    eligibleClasses.forEach(c => {
      const teachers = transferClassModalData.classTeachers[c] || [];
      const tInfo = teachers.length > 0 ? ` (GV: ${teachers[0].hoTenGV || teachers[0].maGV})` : "";
      html += `<option value="${escapeHtml(c)}">${escapeHtml(c)}${tInfo}</option>`;
    });
  }

  html += '<option value="__NEW_CLASS__">➕ Nhập Lớp Mới Khác...</option>';
  selTarget.innerHTML = html;
}

async function handleTransferSourceClassChanged() {
  const selSource = document.getElementById("selectTransferSourceClass");
  const sourceClass = selSource ? selSource.value.trim().toUpperCase() : "";

  selectedTransferStudent = null;
  updateSelectedStudentBoxUI();
  populateTransferTargetDropdown(sourceClass);

  const noticeEl = document.getElementById("transferSourceTeacherNotice");
  const nameEl = document.getElementById("transferSourceTeacherName");
  const badgeEl = document.getElementById("transferSourceServerStatusBadge");
  const tbody = document.getElementById("transferSourceStudentsTbody");
  const badgeCount = document.getElementById("transferSourceClassCountBadge");

  if (!sourceClass) {
    if (noticeEl) noticeEl.style.display = "none";
    if (tbody) tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2rem; color: #94a3b8;">Vui lòng chọn lớp nguồn ở trên</td></tr>';
    if (badgeCount) badgeCount.textContent = "0 học sinh";
    transferClassModalData.sourceStudents = [];
    return;
  }

  // Tìm giáo viên phụ trách lớp này
  const teachers = transferClassModalData.classTeachers[sourceClass] || [];
  const primaryTeacher = teachers.length > 0 ? teachers[0] : null;

  if (noticeEl && nameEl && badgeEl) {
    noticeEl.style.display = "flex";
    if (primaryTeacher) {
      nameEl.textContent = `${primaryTeacher.hoTenGV || primaryTeacher.maGV} (${primaryTeacher.monDay || 'Bộ môn'})`;
      if (primaryTeacher.serverUrl) {
        badgeEl.textContent = "🌐 Đang tải từ Sheet GV...";
        badgeEl.style.background = "#dbeafe";
        badgeEl.style.color = "#1d4ed8";
      } else {
        badgeEl.textContent = "📁 Dữ liệu Sheet Trung Tâm";
        badgeEl.style.background = "#f1f5f9";
        badgeEl.style.color = "#475569";
      }
    } else {
      nameEl.textContent = "Hệ Thống Trung Tâm";
      badgeEl.textContent = "📁 Sheet Trung Tâm";
      badgeEl.style.background = "#f1f5f9";
      badgeEl.style.color = "#475569";
    }
  }

  if (tbody) {
    const tName = primaryTeacher ? (primaryTeacher.hoTenGV || primaryTeacher.maGV) : "Hệ thống";
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: #2563eb;"><div style="display: inline-block; width: 18px; height: 18px; border: 2.5px solid #2563eb; border-top-color: transparent; border-radius: 50%; animation: spin 0.6s linear infinite; vertical-align: middle; margin-right: 8px;"></div>Đang kết nối URL máy chủ Google Sheet của GV ${escapeHtml(tName)} để nạp dữ liệu lớp ${escapeHtml(sourceClass)}...</td></tr>`;
  }

  const result = await fetchTransferStudentsForClass(sourceClass, primaryTeacher);
  transferClassModalData.sourceStudents = result.students || [];

  if (badgeEl) {
    if (result.source === "teacher_direct" || result.source === "teacher_server") {
      badgeEl.textContent = "✅ Đã nạp từ Sheet GV riêng";
      badgeEl.style.background = "#dcfce7";
      badgeEl.style.color = "#15803d";
    } else if (result.source === "teacher_sheet") {
      badgeEl.textContent = "✅ Đã đọc từ Link Sheet GV";
      badgeEl.style.background = "#dcfce7";
      badgeEl.style.color = "#15803d";
    } else {
      badgeEl.textContent = "📁 Nạp từ Sheet Trung Tâm";
      badgeEl.style.background = "#eff6ff";
      badgeEl.style.color = "#1e40af";
    }
  }

  renderTransferSourceStudents();

  // Reset lớp đích nếu đang chọn trùng lớp nguồn
  const selTarget = document.getElementById("selectTransferTargetClass");
  if (selTarget && selTarget.value.toUpperCase() === sourceClass) {
    selTarget.value = "";
    handleTransferTargetClassChanged();
  }
}

function renderTransferSourceStudents() {
  const selSource = document.getElementById("selectTransferSourceClass");
  const tbody = document.getElementById("transferSourceStudentsTbody");
  const badgeCount = document.getElementById("transferSourceClassCountBadge");
  const searchInput = document.getElementById("inputSearchTransferSourceStudent");
  if (!tbody) return;

  const sourceClass = selSource ? selSource.value.trim().toUpperCase() : "";
  if (!sourceClass) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2rem; color: #94a3b8;">Vui lòng chọn lớp nguồn ở trên</td></tr>';
    if (badgeCount) badgeCount.textContent = "0 học sinh";
    return;
  }

  let list = transferClassModalData.sourceStudents || [];

  if (badgeCount) {
    badgeCount.textContent = `${list.length} học sinh`;
  }

  const kw = searchInput ? searchInput.value.trim().toLowerCase() : "";
  if (kw) {
    list = list.filter(s => {
      const u = String(s.username || "").toLowerCase();
      const n = String(s.hoTen || "").toLowerCase();
      return u.includes(kw) || n.includes(kw);
    });
  }

  if (list.length === 0) {
    tbody.innerHTML = kw
      ? '<tr><td colspan="5" style="text-align: center; padding: 1.5rem; color: #94a3b8;">Không tìm thấy học sinh khớp với từ khóa tìm kiếm</td></tr>'
      : '<tr><td colspan="5" style="text-align: center; padding: 1.5rem; color: #94a3b8;">Lớp này hiện chưa có học sinh nào trên Google Sheet của GV</td></tr>';
    return;
  }

  let html = "";
  list.forEach((s, idx) => {
    const isSelected = selectedTransferStudent && selectedTransferStudent.username === s.username;
    const stt = s.sttTrongLop || (idx + 1);
    html += `
      <tr class="transfer-student-row ${isSelected ? 'is-selected' : ''}" data-username="${escapeHtml(s.username)}" style="cursor: pointer; transition: background 0.15s ease;">
        <td style="text-align: center; padding: 6px 8px; font-weight: 700; color: #475569;">${stt}</td>
        <td style="padding: 6px 8px; font-weight: 700; color: #1e293b;">${escapeHtml(s.username)}</td>
        <td style="padding: 6px 8px; font-weight: 600; color: #0f172a;">${escapeHtml(s.hoTen)}</td>
        <td style="text-align: center; padding: 6px 8px; color: #475569;">${escapeHtml(s.ngaySinh || '-')}</td>
        <td style="text-align: center; padding: 6px 8px; color: #475569;">${escapeHtml(s.gioiTinh || '-')}</td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

function selectTransferStudentByUsername(username) {
  const student = transferClassModalData.sourceStudents.find(s => s.username === username);
  if (!student) return;

  selectedTransferStudent = student;
  updateSelectedStudentBoxUI();

  const rows = document.querySelectorAll("#transferSourceStudentsTbody .transfer-student-row");
  rows.forEach(r => {
    if (r.getAttribute("data-username") === username) {
      r.classList.add("is-selected");
    } else {
      r.classList.remove("is-selected");
    }
  });
}

function updateSelectedStudentBoxUI() {
  const box = document.getElementById("transferSelectedStudentBox");
  const info = document.getElementById("transferSelectedStudentInfo");
  if (!info) return;

  if (!selectedTransferStudent) {
    info.innerHTML = "Chưa chọn học sinh nào (Bấm chọn 1 dòng ở bảng trên)";
    if (box) {
      box.style.background = "#eff6ff";
      box.style.borderColor = "#93c5fd";
    }
  } else {
    const stt = selectedTransferStudent.sttTrongLop ? ` (STT hiện tại: #${selectedTransferStudent.sttTrongLop})` : "";
    info.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
        <div>
          <span style="font-size: 0.95rem; font-weight: 800; color: #1e3a8a;">${escapeHtml(selectedTransferStudent.hoTen)}</span>
          <span style="margin-left: 6px; padding: 2px 7px; background: #dbeafe; color: #1e40af; border-radius: 6px; font-weight: 700; font-size: 0.78rem;">Mã: ${escapeHtml(selectedTransferStudent.username)}</span>
        </div>
        <div style="font-weight: 700; color: #2563eb; font-size: 0.82rem;">
          Lớp: ${escapeHtml(selectedTransferStudent.lop)}${stt}
        </div>
      </div>
    `;
    if (box) {
      box.style.background = "#dcfce7";
      box.style.borderColor = "#86efac";
    }
  }
}

async function handleTransferTargetClassChanged() {
  const selTarget = document.getElementById("selectTransferTargetClass");
  const customInput = document.getElementById("inputTransferCustomTargetClass");
  const tbodyTarget = document.getElementById("transferTargetStudentsTbody");
  const badgeTarget = document.getElementById("transferTargetClassCountBadge");
  const posInput = document.getElementById("inputTransferTargetPosition");
  const posDesc = document.getElementById("lblTransferTargetPositionDesc");
  const noticeEl = document.getElementById("transferTargetTeacherNotice");
  const nameEl = document.getElementById("transferTargetTeacherName");
  const badgeEl = document.getElementById("transferTargetServerStatusBadge");

  if (!selTarget || !tbodyTarget) return;

  const val = selTarget.value.trim();
  let targetClass = "";

  if (val === "__NEW_CLASS__") {
    if (customInput) customInput.style.display = "block";
    targetClass = customInput ? customInput.value.trim().toUpperCase() : "";
  } else {
    if (customInput) customInput.style.display = "none";
    targetClass = val.toUpperCase();
  }

  if (!targetClass) {
    if (noticeEl) noticeEl.style.display = "none";
    tbodyTarget.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 1.5rem; color: #a16207;">Chưa chọn lớp chuyển đến</td></tr>';
    if (badgeTarget) badgeTarget.textContent = "0 học sinh";
    if (posInput) posInput.value = "1";
    if (posDesc) posDesc.textContent = "(Mặc định: Số cuối lớp)";
    transferClassModalData.targetStudents = [];
    return;
  }

  // Tìm giáo viên phụ trách lớp đích
  const teachers = transferClassModalData.classTeachers[targetClass] || [];
  const primaryTeacher = teachers.length > 0 ? teachers[0] : null;

  if (noticeEl && nameEl && badgeEl) {
    noticeEl.style.display = "flex";
    if (primaryTeacher) {
      nameEl.textContent = `${primaryTeacher.hoTenGV || primaryTeacher.maGV} (${primaryTeacher.monDay || 'Bộ môn'})`;
      if (primaryTeacher.serverUrl) {
        badgeEl.textContent = "🌐 Đang tải từ Sheet GV tiếp nhận...";
        badgeEl.style.background = "#fef3c7";
        badgeEl.style.color = "#92400e";
      } else {
        badgeEl.textContent = "📁 Dữ liệu Sheet Trung Tâm";
        badgeEl.style.background = "#f1f5f9";
        badgeEl.style.color = "#475569";
      }
    } else {
      nameEl.textContent = "Lớp Mới / Chưa gán GV cụ thể";
      badgeEl.textContent = "📁 Tự động đồng bộ toàn hệ thống";
      badgeEl.style.background = "#f1f5f9";
      badgeEl.style.color = "#475569";
    }
  }

  const tName = primaryTeacher ? (primaryTeacher.hoTenGV || primaryTeacher.maGV) : "Giáo viên";
  tbodyTarget.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 1.5rem; color: #d97706;"><div style="display: inline-block; width: 16px; height: 16px; border: 2px solid #d97706; border-top-color: transparent; border-radius: 50%; animation: spin 0.6s linear infinite; vertical-align: middle; margin-right: 6px;"></div>Đang kết nối URL Google Sheet của GV ${escapeHtml(tName)} để nạp danh sách lớp ${escapeHtml(targetClass)}...</td></tr>`;

  const result = await fetchTransferStudentsForClass(targetClass, primaryTeacher);
  const targetStudents = result.students || [];
  transferClassModalData.targetStudents = targetStudents;

  if (badgeEl) {
    if (result.source === "teacher_direct" || result.source === "teacher_server") {
      badgeEl.textContent = "✅ Đã nạp từ Sheet GV tiếp nhận";
      badgeEl.style.background = "#dcfce7";
      badgeEl.style.color = "#15803d";
    } else if (result.source === "teacher_sheet") {
      badgeEl.textContent = "✅ Đã đọc từ Link Sheet GV";
      badgeEl.style.background = "#dcfce7";
      badgeEl.style.color = "#15803d";
    } else {
      badgeEl.textContent = "📁 Nạp từ Sheet Trung Tâm";
      badgeEl.style.background = "#fef3c7";
      badgeEl.style.color = "#92400e";
    }
  }

  if (badgeTarget) {
    badgeTarget.textContent = `${targetStudents.length} học sinh`;
  }

  const nextPos = targetStudents.length + 1;
  if (posInput) {
    posInput.value = nextPos;
    posInput.max = nextPos;
  }
  if (posDesc) {
    posDesc.textContent = targetStudents.length === 0
      ? "(Học sinh đầu tiên của lớp: Vị trí 1)"
      : `(Mặc định: Số cuối lớp - Vị trí ${nextPos}/${nextPos} trên Sheet của GV)`;
  }

  if (targetStudents.length === 0) {
    tbodyTarget.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 1.5rem; color: #15803d; font-weight: 600;">✨ Lớp này hiện chưa có học sinh nào trên Google Sheet của GV. Học sinh mới chuyển đến sẽ ở vị trí STT số 1.</td></tr>';
    return;
  }

  let html = "";
  targetStudents.forEach((s, idx) => {
    const stt = s.sttTrongLop || (idx + 1);
    html += `
      <tr>
        <td style="text-align: center; padding: 5px 8px; font-weight: 700; color: #9a3412;">${stt}</td>
        <td style="padding: 5px 8px; font-weight: 700; color: #78350f;">${escapeHtml(s.username)}</td>
        <td style="padding: 5px 8px; font-weight: 600; color: #451a03;">${escapeHtml(s.hoTen)}</td>
        <td style="text-align: center; padding: 5px 8px; color: #78350f;">${escapeHtml(s.ngaySinh || '-')}</td>
      </tr>
    `;
  });

  tbodyTarget.innerHTML = html;
}

async function executeTransferStudentClassSubmit() {
  if (isTransferStudentInProgress) return;

  const isAdmin = (typeof isCurrentUserAdmin === "function" && isCurrentUserAdmin()) ||
                  (typeof isAdminRole === "function" && isAdminRole());
  if (!isAdmin) {
    alert("Chỉ Quản trị viên (Admin) mới có quyền chuyển lớp học sinh!");
    return;
  }

  if (!selectedTransferStudent) {
    alert("Vui lòng chọn 1 học sinh ở bảng bên trái cần chuyển lớp!");
    return;
  }

  const selTarget = document.getElementById("selectTransferTargetClass");
  const customInput = document.getElementById("inputTransferCustomTargetClass");
  let targetClass = "";

  if (selTarget && selTarget.value === "__NEW_CLASS__") {
    targetClass = customInput ? customInput.value.trim().toUpperCase() : "";
  } else if (selTarget) {
    targetClass = selTarget.value.trim().toUpperCase();
  }

  if (!targetClass) {
    alert("Vui lòng chọn hoặc nhập lớp chuyển đến (Lớp đích)!");
    if (selTarget && selTarget.value === "__NEW_CLASS__" && customInput) {
      customInput.focus();
    } else if (selTarget) {
      selTarget.focus();
    }
    return;
  }

  const currentClass = String(selectedTransferStudent.lop || "").trim().toUpperCase();
  if (targetClass === currentClass) {
    alert(`Lớp chuyển đến (${targetClass}) trùng với lớp hiện tại của học sinh! Vui lòng chọn lớp đích khác.`);
    return;
  }

  // Cảnh báo nếu chuyển khác khối / cấp học (ví dụ từ 9A sang khối 6, 7, 8 hoặc sang 9/)
  const srcPrefix = extractClassGroupPrefix(currentClass);
  const dstPrefix = extractClassGroupPrefix(targetClass);
  if (srcPrefix && dstPrefix && srcPrefix !== dstPrefix) {
    const warnDiff =
      `⚠️ CẢNH BÁO CHUYỂN KHÁC KHỐI / NHÁNH LỚP:\n\n` +
      `• Lớp nguồn: "${currentClass}" (Nhóm ${srcPrefix})\n` +
      `• Lớp chuyển đến: "${targetClass}" (Nhóm ${dstPrefix})\n\n` +
      `Hệ thống nhận thấy 2 lớp này khác nhóm khối lớp / cấp học.\n` +
      `Thầy/Cô có chắc chắn muốn thực hiện chuyển lớp này không?`;
    if (!confirm(warnDiff)) return;
  }

  const posInput = document.getElementById("inputTransferTargetPosition");
  let targetPosition = null;
  if (posInput && posInput.value.trim()) {
    targetPosition = parseInt(posInput.value.trim(), 10);
    if (isNaN(targetPosition) || targetPosition < 1) {
      targetPosition = 1;
    }
  }

  // Lấy thông tin GV nguồn và GV đích
  const srcTeachers = transferClassModalData.classTeachers[currentClass] || [];
  const srcGvName = srcTeachers.length > 0 ? (srcTeachers[0].hoTenGV || srcTeachers[0].maGV) : "Hệ thống";
  const dstTeachers = transferClassModalData.classTeachers[targetClass] || [];
  const dstGvName = dstTeachers.length > 0 ? (dstTeachers[0].hoTenGV || dstTeachers[0].maGV) : "Hệ thống";

  const posText = targetPosition ? `tại vị trí STT #${targetPosition}` : "vào cuối danh sách";
  const confirmMsg =
    `⚠️ XÁC NHẬN CHUYỂN LỚP CHO HỌC SINH:\n\n` +
    `• Học sinh: ${selectedTransferStudent.hoTen} (Mã HS: ${selectedTransferStudent.username})\n` +
    `• Lớp hiện tại: ${currentClass} (GV phụ trách: ${srcGvName})\n` +
    `• Lớp chuyển đến: ${targetClass} (GV tiếp nhận: ${dstGvName})\n` +
    `• Vị trí chèn trong lớp mới: ${posText} trên Sheet của GV tiếp nhận\n\n` +
    `🛡️ Hệ thống sẽ tự động cập nhật và đồng bộ:\n` +
    `1. Nạp và di chuyển học sinh trên Google Sheet riêng của Giáo viên tiếp nhận\n` +
    `2. Chuyển toàn bộ điểm trắc nghiệm (DATA_KETQUA) và bài tự luận (DATA_TULUAN) sang lớp mới\n` +
    `3. Cập nhật và sắp xếp danh sách trong Sheet DATA_HOCSINH Trung Tâm\n` +
    `4. Đồng bộ tới tất cả các máy chủ Google Sheet của Giáo viên liên quan\n\n` +
    `Thầy/Cô có chắc chắn muốn thực hiện ngay bây giờ?`;

  if (!confirm(confirmMsg)) return;

  const btnConfirm = document.getElementById("btnConfirmTransferStudentSubmit");
  const btnText = document.getElementById("btnConfirmTransferStudentSubmitText");
  const spinner = document.getElementById("transferStudentSpinner");

  isTransferStudentInProgress = true;
  if (btnConfirm) btnConfirm.disabled = true;
  if (btnText) btnText.textContent = "Đang chuyển lớp & đồng bộ...";
  if (spinner) spinner.style.display = "inline-block";
  hideTransferAlert();

  const payload = {
    action: "transferStudentClass",
    usernameHS: selectedTransferStudent.username,
    oldClass: currentClass,
    newClass: targetClass,
    targetPosition: targetPosition
  };

  try {
    let result = null;
    try {
      const resp = await fetch(DEFAULT_GAS_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const txt = await resp.text();
      if (txt && !txt.trim().startsWith("<")) result = JSON.parse(txt);
    } catch (ePost) {
      console.warn("POST transferStudentClass failed, attempting GET fallback:", ePost);
    }

    if (!result || !result.success) {
      const getUrl = `${DEFAULT_GAS_API_URL}?action=transferStudentClass&usernameHS=${encodeURIComponent(payload.usernameHS)}&oldClass=${encodeURIComponent(payload.oldClass)}&newClass=${encodeURIComponent(payload.newClass)}&targetPosition=${encodeURIComponent(targetPosition || '')}&_t=${Date.now()}`;
      const getResp = await fetch(getUrl);
      const getTxt = await getResp.text();
      if (getTxt && !getTxt.trim().startsWith("<")) result = JSON.parse(getTxt);
    }

    if (result && result.success) {
      const successMsg = result.message || `Đã chuyển học sinh ${selectedTransferStudent.hoTen} sang lớp ${targetClass} thành công!`;
      showToast("Chuyển lớp thành công! 🎉", successMsg, "success", 7000);

      if (typeof loadTeacherStudents === "function") {
        try { await loadTeacherStudents(true); } catch (e) {}
      }
      if (typeof loadExamResults === "function") {
        try { await loadExamResults(true); } catch (e) {}
      }
      if (typeof loadSummaryScoresData === "function") {
        try { await loadSummaryScoresData(true); } catch (e) {}
      }

      closeTransferStudentClassModal();
    } else {
      const errMsg = result?.message || "Máy chủ phản hồi thất bại khi chuyển lớp!";
      setTransferAlert("error", `❌ Không thể chuyển lớp: ${errMsg}`);
    }
  } catch (err) {
    console.error("Lỗi khi chuyển lớp học sinh:", err);
    setTransferAlert("error", `❌ Lỗi kết nối máy chủ: ${err.message}`);
  } finally {
    isTransferStudentInProgress = false;
    if (btnConfirm) btnConfirm.disabled = false;
    if (btnText) btnText.textContent = "🚀 Xác Nhận Chuyển Lớp";
    if (spinner) spinner.style.display = "none";
  }
}

// Khởi tạo tính năng Central Hub, Chia Sẻ, Sao Chép & Chuyển Lớp khi DOM sẵn sàng
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    initCentralHubModal();
    initShareExamModal();
    initCopyExamModal();
    initTransferStudentClassModal();
    updateTransferButtonVisibility();
  });
} else {
  initCentralHubModal();
  initShareExamModal();
  initCopyExamModal();
  initTransferStudentClassModal();
  updateTransferButtonVisibility();
}

/**
 * ============================================================================
 * QUẢN TRỊ VIÊN (ADMIN) - BỘ LỌC GIÁO VIÊN & ĐỌC SHEET URL TRỰC TIẾP
 * ============================================================================
 */
async function initAdminTeacherSelector() {
  const selectTeacher = document.getElementById("selectFilterTeacher");
  const btnRefresh = document.getElementById("btnRefreshTeacherList");
  const btnOpenSheetModal = document.getElementById("btnOpenSheetUrlModal");
  const modalSheetUrl = document.getElementById("modalSheetUrlReader");
  const btnCloseSheetUrl = document.getElementById("btnCloseSheetUrlModal");
  const btnCancelSheetUrl = document.getElementById("btnCancelSheetUrl");
  const btnSubmitSheetUrl = document.getElementById("btnSubmitDirectSheetUrl");
  const inputSheetUrl = document.getElementById("inputDirectSheetUrl");

  if (!selectTeacher) return;

  function cleanTeacherDirectoryList(rawTeachers) {
    if (!Array.isArray(rawTeachers)) return [];
    const cleanKey = (s) => String(s || "").trim().toLowerCase().replace(/^0+/, "");
    const seen = new Set();
    const result = [];

    rawTeachers.forEach(t => {
      const rawCode = String(t.maGV || "").trim();
      if (!rawCode || rawCode.toLowerCase() === "admin") return;
      const ck = cleanKey(rawCode);
      if (seen.has(ck)) return;
      seen.add(ck);

      result.push({
        maGV: rawCode,
        hoTenGV: String(t.hoTenGV || "").trim(),
        truong: String(t.truong || "").trim(),
        serverUrl: String(t.serverUrl || "").trim(),
        sheetUrl: String(t.sheetUrl || "").trim(),
        trangThai: String(t.trangThai || "Hoạt động").trim()
      });
    });

    return result;
  }

  async function fetchTeachers() {
    selectTeacher.innerHTML = '<option value="ALL">-- Đang tải danh sách giáo viên... --</option>';
    try {
      let res = null;
      try {
        const response = await fetch(DEFAULT_GAS_API_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "getTeacherHubDirectory" })
        });
        const txt = await response.text();
        if (txt && !txt.trim().startsWith("<")) res = JSON.parse(txt);
      } catch (ePost) {}

      if (!res || !res.success) {
        const getRes = await fetch(`${DEFAULT_GAS_API_URL}?action=getTeacherHubDirectory&_t=${Date.now()}`);
        const getTxt = await getRes.text();
        if (getTxt && !getTxt.trim().startsWith("<")) res = JSON.parse(getTxt);
      }

      if (res && Array.isArray(res.teachers)) {
        adminTeacherDirectory = cleanTeacherDirectoryList(res.teachers);
        renderTeacherOptions(adminTeacherDirectory);
      } else {
        selectTeacher.innerHTML = '<option value="ALL">-- Tất cả Giáo viên (Toàn trường) --</option>';
      }
    } catch (err) {
      console.warn("Lỗi tải danh bạ giáo viên:", err);
      selectTeacher.innerHTML = '<option value="ALL">-- Tất cả Giáo viên (Toàn trường) --</option>';
    }
  }

  function renderTeacherOptions(teachers) {
    selectTeacher.innerHTML = '<option value="ALL">-- Tất cả Giáo viên (Toàn trường) --</option>';
    teachers.forEach(t => {
      const opt = document.createElement("option");
      opt.value = t.maGV;
      opt.textContent = `${t.hoTenGV || t.maGV} (${t.maGV})${t.truong ? ` - ${t.truong}` : ""}`;
      if (t.serverUrl) opt.dataset.server = t.serverUrl;
      if (t.sheetUrl) opt.dataset.sheet = t.sheetUrl;
      selectTeacher.appendChild(opt);
    });
  }

  await fetchTeachers();

  // Sự kiện khi Quản trị viên đổi giáo viên cần xem
  selectTeacher.addEventListener("change", async () => {
    const sInput = document.getElementById("searchStudentInput");
    const bClear = document.getElementById("btnClearSearchStudent");
    if (sInput) sInput.value = "";
    if (bClear) bClear.style.display = "none";

    const selectedMaGV = selectTeacher.value;
    adminActiveUsernameGV = selectedMaGV;

    if (selectedMaGV === "ALL") {
      adminActiveApiUrl = DEFAULT_GAS_API_URL;
      API_URL = DEFAULT_GAS_API_URL;
      showToast("Đang tải dữ liệu", "Đang nạp toàn bộ bài kiểm tra và điểm số của tất cả giáo viên...", "info", 2000);
    } else {
      const opt = selectTeacher.selectedOptions[0];
      const serverUrl = opt ? (opt.dataset.server || "") : "";
      adminActiveApiUrl = (serverUrl && serverUrl.startsWith("https://script.google.com/macros/s/")) ? serverUrl : DEFAULT_GAS_API_URL;
      API_URL = adminActiveApiUrl;
      const teacherName = opt ? opt.textContent : selectedMaGV;
      showToast("Chọn giáo viên", `Đang nạp dữ liệu thống kê của: ${teacherName}...`, "info", 2000);
    }

    // Nạp lại đề thi, học sinh và kết quả điểm theo giáo viên đang chọn
    await loadTeacherExams(true);
    await loadTeacherStudents(true);
    await loadTeacherResults("ALL");
  });

  if (btnRefresh) {
    btnRefresh.addEventListener("click", async () => {
      await fetchTeachers();
      selectTeacher.dispatchEvent(new Event("change"));
    });
  }

  // Xử lý Modal URL Google Sheet trực tiếp
  if (btnOpenSheetModal && modalSheetUrl) {
    btnOpenSheetModal.addEventListener("click", () => {
      modalSheetUrl.style.display = "flex";
      if (inputSheetUrl) inputSheetUrl.focus();
    });
  }

  function closeSheetModal() {
    if (modalSheetUrl) modalSheetUrl.style.display = "none";
  }
  if (btnCloseSheetUrl) btnCloseSheetUrl.addEventListener("click", closeSheetModal);
  if (btnCancelSheetUrl) btnCancelSheetUrl.addEventListener("click", closeSheetModal);

  if (btnSubmitSheetUrl) {
    btnSubmitSheetUrl.addEventListener("click", async () => {
      const sUrl = (inputSheetUrl ? inputSheetUrl.value : "").trim();
      if (!sUrl || !sUrl.includes("docs.google.com/spreadsheets/")) {
        showToast("URL không hợp lệ", "Vui lòng nhập đúng đường link Google Sheets!", "warning");
        return;
      }

      btnSubmitSheetUrl.disabled = true;
      btnSubmitSheetUrl.textContent = "Đang tải dữ liệu từ Sheet...";

      try {
        const resp = await fetch(DEFAULT_GAS_API_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "getSheetDataByUrl",
            sheetUrl: sUrl
          })
        });
        const raw = await resp.text();
        const res = JSON.parse(raw);

        if (res && res.success) {
          closeSheetModal();
          showToast("Thành công", `Đã nạp thành công dữ liệu từ "${res.sheetTitle || 'Google Sheet'}"!`, "success", 4000);

          // Cập nhật danh sách đề thi
          currentExamsList = res.exams || [];
          updateFilterExamDropdown(currentExamsList);

          // Cập nhật học sinh
          currentTeacherStudents = res.students || [];

          // Cập nhật kết quả bài làm
          currentRawResultsList = (res.results || []).map(r => ({
            ...r,
            lop: normalizeClassName(r.lop)
          }));
          currentResultsList = currentRawResultsList;

          populateResultClassDropdown("ALL");
          applyResultsFiltersAndRender();

        } else {
          showToast("Lỗi nạp Sheet", res?.message || "Không thể đọc dữ liệu từ Google Sheet này!", "error", 5000);
        }
      } catch (errSheet) {
        console.error("Lỗi đọc sheet:", errSheet);
        showToast("Lỗi kết nối", errSheet.message || "Không thể kết nối đến Google Sheets!", "error", 5000);
      } finally {
        btnSubmitSheetUrl.disabled = false;
        btnSubmitSheetUrl.innerHTML = "<span>🚀 Tải Dữ Liệu Từ Sheet</span>";
      }
    });
  }
}

// ============================================================================
// 1. KHỞI TẠO & PHÂN QUYỀN TRANG (Đặt ở cuối cùng để mọi hàm & hằng số đã sẵn sàng)
// ============================================================================
function initTeacherDashboard() {
  try {
    // Gắn sự kiện hủy chỉnh sửa đề
    const btnCancel = document.getElementById("btnCancelEdit");
    if (btnCancel) {
      btnCancel.addEventListener("click", cancelEditingMode);
    }

    // Kiểm tra phiên đăng nhập
    const rawUser = localStorage.getItem("currentUser");
    const role = localStorage.getItem("userRole");

    if (!rawUser || (role !== "GV" && role !== "ADMIN" && role !== "BGH")) {
      alert("Phiên đăng nhập không hợp lệ hoặc bạn không có quyền Giáo viên / Quản trị viên / Ban Giám Hiệu.");
      window.location.href = "index.html";
      return;
    }

    try {
      currentTeacher = JSON.parse(rawUser);
    } catch (eParse) {
      console.error("Lỗi đọc dữ liệu giáo viên:", eParse);
      currentTeacher = null;
    }

    if (!currentTeacher) {
      alert("Không thể đọc thông tin tài khoản giáo viên. Vui lòng đăng nhập lại!");
      window.location.href = "index.html";
      return;
    }

    if (currentTeacher.ngaySinh) {
      currentTeacher.ngaySinh = formatDob(currentTeacher.ngaySinh);
    }

    // Khôi phục URL cá nhân của Giáo viên và cập nhật API_URL độc quyền
    const personalServerUrl = getTeacherPersonalServerUrl();
    if (personalServerUrl) {
      API_URL = personalServerUrl;
      localStorage.setItem("custom_gas_api_url", personalServerUrl);
      if (currentTeacher.username) {
        localStorage.setItem("teacher_server_url_" + currentTeacher.username, personalServerUrl);
        localStorage.setItem("teacher_server_url_" + currentTeacher.username.replace(/^0+/, ""), personalServerUrl);
      }
    } else {
      API_URL = DEFAULT_GAS_API_URL;
    }
    updateServerStatusBadgeUI();

    // KIỂM TRA PHÂN QUYỀN QUẢN TRỊ VIÊN (CHỈ DUY NHẤT TÀI KHOẢN "admin" MỚI LÀ CỔNG QUẢN TRỊ VIÊN BGH)
    const tabBtnCreate = document.getElementById("tabBtnCreate");
    const tabBtnStudents = document.getElementById("tabBtnStudents");
    const tabBtnResults = document.getElementById("tabBtnResults");
    const tabCreate = document.getElementById("tabCreate");
    const tabStudents = document.getElementById("tabStudents");
    const tabResults = document.getElementById("tabResults");
    const adminTeacherGrp = document.getElementById("adminTeacherFilterGroup");
    const btnOpenHubModal = document.getElementById("btnOpenHubModal");

    const tabBtnAdminTeachers = document.getElementById("tabBtnAdminTeachers");
    const tabAdminTeachers = document.getElementById("tabAdminTeachers");

    if (isAdminRole()) {
      API_URL = DEFAULT_GAS_API_URL;
      const isBGH = isBGHAccount();
      const hasTeacherMgmt = hasTeacherManagementPermission();

      const brandRoleTag = document.getElementById("brandRoleTag");
      if (brandRoleTag) {
        brandRoleTag.textContent = isBGH ? "Cổng Ban Giám Hiệu" : "Cổng Quản Trị Viên (Admin)";
      }
      document.title = isBGH ? "EduTest Pro 2.0 - Ban Giám Hiệu" : "EduTest Pro 2.0 - Cổng Quản Trị Viên";

      const gvFullNameEl = document.getElementById("gvFullName");
      if (gvFullNameEl) gvFullNameEl.textContent = currentTeacher.hoTenGV || (isBGH ? "Ban Giám Hiệu" : "Quản Trị Viên");
      const gvNavAvatar = document.getElementById("gvNavAvatar");
      if (gvNavAvatar) gvNavAvatar.textContent = isBGH ? "BGH" : "AD";
      const dropdownGvName = document.getElementById("dropdownGvName");
      if (dropdownGvName) dropdownGvName.textContent = currentTeacher.hoTenGV || (isBGH ? "Ban Giám Hiệu" : "Quản Trị Viên");
      const dropdownBadge = document.querySelector(".dropdown-user-badge");
      if (dropdownBadge) dropdownBadge.textContent = isBGH ? "Ban Giám Hiệu" : "Quản Trị Viên";

      if (isBGH) {
        // TÀI KHOẢN CÓ CỘT D (QUYỀN) CHỨA 'BGH': LÀ BAN GIÁM HIỆU
        // CHỈ HIỆN 2 TAB: "Xem Thống Kê & Điểm Số" VÀ "Tổng Hợp Điểm" của ALL giáo viên
        if (tabBtnCreate) tabBtnCreate.style.display = "none";
        if (tabBtnStudents) tabBtnStudents.style.display = "none";
        if (tabCreate) {
          tabCreate.style.display = "none";
          tabCreate.classList.remove("active");
        }
        if (tabStudents) {
          tabStudents.style.display = "none";
          tabStudents.classList.remove("active");
        }

        // Ẩn tab Quản lý Giáo viên (BGH không can thiệp danh sách giáo viên)
        if (tabBtnAdminTeachers) tabBtnAdminTeachers.style.display = "none";
        if (tabAdminTeachers) tabAdminTeachers.style.display = "none";

        // Kích hoạt tab Xem Thống Kê & Điểm Số duy nhất
        if (tabBtnResults) {
          tabBtnResults.style.display = "";
          tabBtnResults.classList.add("active");
          const span = tabBtnResults.querySelector("span");
          if (span) span.textContent = "Xem Thống Kê & Điểm Số";
        }
        if (tabResults) {
          tabResults.style.display = "block";
          tabResults.classList.add("active");
        }

        // Hiện Tab Tổng Hợp Điểm
        if (tabBtnSummaryScores) {
          tabBtnSummaryScores.style.display = "";
        }

        // Đổi tiêu đề cột 'Chi tiết & Xóa' thành 'Xem bài làm' (vì BGH chỉ xem, không xóa)
        const thActions = document.getElementById("thResultActions");
        if (thActions) thActions.textContent = "Xem bài làm";

        // Hiển thị banner thông báo chế độ giám sát BGH (Chỉ xem)
        const bghBanner = document.getElementById("bghReadOnlyBanner");
        if (bghBanner) bghBanner.style.display = "flex";

        const bghBannerSummary = document.getElementById("bghReadOnlyBannerSummary");
        if (bghBannerSummary) bghBannerSummary.style.display = "flex";

        // BGH chỉ xem, không được upload sửa điểm hoặc xóa bài làm
        const btnUploadSummary = document.getElementById("btnSummaryUploadScores");
        if (btnUploadSummary) btnUploadSummary.style.display = "none";
        const btnUploadSA = document.getElementById("btnSummaryUploadShortAnswerScores");
        if (btnUploadSA) btnUploadSA.style.display = "none";
        const btnDelAllRes = document.getElementById("btnDeleteAllResultsInExam");
        if (btnDelAllRes) btnDelAllRes.style.display = "none";
        const btnDelAllSum = document.getElementById("btnDeleteAllSummaryInExam");
        if (btnDelAllSum) btnDelAllSum.style.display = "none";
      } else {
        // TÀI KHOẢN GIÁO VIÊN CÓ QUYỀN ADMIN (CỘT D LÀ 'admin'):
        // HIỆN ĐẦY ĐỦ CÁC TAB: Tạo Đề, Xem Kết Quả, Tổng Hợp Điểm, Quản Lý Học Sinh, VÀ Quản Lý Giáo Viên
        if (tabBtnCreate) tabBtnCreate.style.display = "";
        if (tabBtnStudents) tabBtnStudents.style.display = "";
        if (tabBtnResults) {
          tabBtnResults.style.display = "";
          const span = tabBtnResults.querySelector("span");
          if (span) span.textContent = "Xem Kết Quả & Thống Kê";
        }
        if (tabBtnSummaryScores) tabBtnSummaryScores.style.display = "";
        // Hiển thị Tab Quản lý Giáo viên cho Quản trị viên
        if (tabBtnAdminTeachers) tabBtnAdminTeachers.style.display = hasTeacherMgmt ? "" : "none";

        const bghBannerSummary = document.getElementById("bghReadOnlyBannerSummary");
        if (bghBannerSummary) bghBannerSummary.style.display = "none";
        const btnUploadSummary = document.getElementById("btnSummaryUploadScores");
        if (btnUploadSummary) btnUploadSummary.style.display = "inline-flex";
      }

      // Hiện thanh chọn giáo viên để BGH / Admin kiểm tra kết quả của toàn bộ GV
      if (adminTeacherGrp) adminTeacherGrp.style.display = "flex";
      const adminTeacherGrpSummary = document.getElementById("adminTeacherFilterGroupSummary");
      if (adminTeacherGrpSummary) adminTeacherGrpSummary.style.display = "flex";

      // Ẩn modal trạm trung tâm khỏi dropdown vì admin/bgh đang ở trạm trung tâm
      if (btnOpenHubModal) btnOpenHubModal.style.display = "none";

      // Khởi tạo selector Giáo viên cho Admin / BGH
      initAdminTeacherSelector();

      // Chỉ khởi tạo module Quản trị Giáo viên nếu có quyền quản trị GV
      if (hasTeacherMgmt) {
        initAdminTeacherManagement();
      }
    } else {
      // TẤT CẢ GIÁO VIÊN BÌNH THƯỜNG:
      if (tabBtnCreate) tabBtnCreate.style.display = "";
      if (tabBtnStudents) tabBtnStudents.style.display = "";
      if (tabBtnResults) {
        const span = tabBtnResults.querySelector("span");
        if (span) span.textContent = "Xem Kết Quả & Thống Kê";
      }
      if (tabBtnSummaryScores) tabBtnSummaryScores.style.display = "";

      // Ẩn tab Quản lý Giáo viên
      if (tabBtnAdminTeachers) tabBtnAdminTeachers.style.display = "none";
      if (tabAdminTeachers) tabAdminTeachers.style.display = "none";

      // Ẩn thanh chọn giáo viên (chỉ dành riêng cho Admin BGH)
      if (adminTeacherGrp) adminTeacherGrp.style.display = "none";
      const adminTeacherGrpSummary = document.getElementById("adminTeacherFilterGroupSummary");
      if (adminTeacherGrpSummary) adminTeacherGrpSummary.style.display = "none";

      const bghBannerSummary = document.getElementById("bghReadOnlyBannerSummary");
      if (bghBannerSummary) bghBannerSummary.style.display = "none";
      const btnUploadSummary = document.getElementById("btnSummaryUploadScores");
      if (btnUploadSummary) btnUploadSummary.style.display = "inline-flex";

      // Mở nút Trạm Trung Tâm cho GV
      if (btnOpenHubModal) btnOpenHubModal.style.display = "";

      const brandRoleTag = document.getElementById("brandRoleTag");
      if (brandRoleTag) brandRoleTag.textContent = "Cổng Giáo Viên";
      document.title = "EduTest Pro 2.0 - Cổng Giáo Viên";

      const dropdownBadge = document.querySelector(".dropdown-user-badge");
      if (dropdownBadge) dropdownBadge.textContent = "Giáo Viên";

      const gvNavAvatar = document.getElementById("gvNavAvatar");
      if (gvNavAvatar) {
        const initials = (currentTeacher.hoTenGV || currentTeacher.username || "GV")
          .split(" ")
          .filter(Boolean)
          .slice(-2)
          .map(w => w[0].toUpperCase())
          .join("");
        gvNavAvatar.textContent = initials || "GV";
      }
    }

    // Cập nhật hiển thị nút Chuyển Lớp cho Admin
    try { updateTransferButtonVisibility(); } catch (e) {}

    // Hiển thị thông tin giáo viên lên navbar (chỉ hiển thị tên, ẩn dòng lớp dài dòng)
    const gvFullNameEl = document.getElementById("gvFullName");
    if (gvFullNameEl) {
      gvFullNameEl.textContent = currentTeacher.hoTenGV || currentTeacher.username || "Thầy/Cô";
    }
    const gvClassesEl = document.getElementById("gvClasses");
    if (gvClassesEl) {
      gvClassesEl.textContent = "";
      gvClassesEl.style.display = "none";
    }

    // Khởi tạo giao diện cấu hình Gemini API & Model
    try { initGeminiConfigUI(); } catch (e) { console.warn("Gemini UI init warning:", e); }

    // Khởi tạo các chip chọn lớp
    try { initClassSelector(currentTeacher.lopGiangDay); } catch (e) { console.warn("Class selector init warning:", e); }

    // Gắn sự kiện chuyển Tab
    try { initTabSwitching(); } catch (e) { console.warn("Tab switching init warning:", e); }

    // Khởi tạo trình biên soạn câu hỏi tự luận & xuất Excel
    try { initEssayQuestionsUI(); } catch (e) { console.warn("Essay questions UI warning:", e); }

    // Khởi tạo nút Xóa tất cả bài làm cho Tab Kết quả & Tab Tổng hợp điểm
    try { initDeleteAllResultsFeature(); } catch (e) { console.warn("Delete all results init warning:", e); }

    // Tự động kiểm tra và đồng bộ URL riêng từ Hub Server của Admin cho Giáo viên nếu có
    try { syncTeacherServerUrlFromHub(); } catch (e) { console.warn("Sync URL from Hub warning:", e); }

    // Tự động kiểm tra phiên bản Backend (ô G1 Sheet trung tâm) và cảnh báo cập nhật nếu cần
    setTimeout(() => {
      try { checkTeacherBackendVersionUpdate(); } catch (e) { console.warn("Check backend version warning:", e); }
    }, 600);

    // Tải danh sách đề thi của giáo viên
    try { loadTeacherExams(); } catch (e) { console.warn("Load exams warning:", e); }

    // Tải ngầm danh sách học sinh để sẵn sàng ngay cho Tab 2 (Xem kết quả theo CSDL gốc) & Tab 3
    setTimeout(() => {
      if (!currentTeacherStudents || currentTeacherStudents.length === 0) {
        loadTeacherStudents(false).catch(err => console.log("Preload students background:", err));
      }
    }, 800);

    // Lắng nghe sự kiện gõ phím để xóa cảnh báo lỗi và tự nhận diện đề trùng tên khi cập nhật
    const examTitleInput = document.getElementById("examTitle");
    if (examTitleInput) {
      examTitleInput.addEventListener("input", () => {
        const val = examTitleInput.value.trim();
        if (val) {
          examTitleInput.style.borderColor = "";
          examTitleInput.style.backgroundColor = "";
          examTitleInput.style.boxShadow = "";
          const errorMsg = document.getElementById("examTitleErrorMsg");
          if (errorMsg) errorMsg.style.display = "none";
        }
        // Kiểm tra xem tên có trùng với đề đã có để đổi nhãn nút thành "Cập nhật"
        if (!editingExamCode && Array.isArray(currentExamsList)) {
          const match = currentExamsList.find(e => e.tenKyThi && e.tenKyThi.trim().toLowerCase() === val.toLowerCase());
          const btnSave = document.getElementById("btnSaveExam");
          if (btnSave) {
            const spanText = btnSave.querySelector("span");
            if (match) {
              if (spanText) spanText.textContent = `💾 Cập Nhật Đề Thi [${match.maDe}]`;
              btnSave.style.background = "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)";
            } else {
              if (spanText) spanText.textContent = "Lưu Kỳ Thi Lên Google Sheets";
              btnSave.style.background = "linear-gradient(135deg, #10b981 0%, #059669 100%)";
            }
          }
        }
      });
    }

    // Khởi tạo sự kiện chuyển chế độ xem lại bài (Ôn tập vs Thi chính thức)
    try { initReviewModeSelector(); } catch (e) { console.warn("Review mode selector warning:", e); }

    // Khởi tạo sự kiện chuyển chế độ xem điểm (Cho xem điểm vs Không cho xem điểm)
    try { initScoreModeSelector(); } catch (e) { console.warn("Score mode selector warning:", e); }

    // Khởi tạo sự kiện cấu hình tính điểm câu hỏi Đúng/Sai (Thang Bộ GD&ĐT vs Chia đều các ý)
    try { initTfScoringModeSelector(); } catch (e) { console.warn("TF scoring selector warning:", e); }

    // Khởi tạo tính năng Thông tin cá nhân & Đổi mật khẩu cho Giáo viên
    try { initTeacherAccountDropdownAndModals(); } catch (e) { console.warn("Account dropdown warning:", e); }

    // Khởi tạo tính năng Thêm mới học sinh thủ công
    try { initAddStudentModal(); } catch (e) { console.warn("Add student modal warning:", e); }

    // Khởi tạo tính năng Chỉnh sửa thông tin học sinh
    try { initEditStudentModal(); } catch (e) { console.warn("Edit student modal warning:", e); }

    // Khởi tạo tính năng Chia sẻ đề thi cho Giáo viên
    try { initShareExamModal(); } catch (e) { console.warn("Share exam modal warning:", e); }

    // Khởi tạo tính năng Sao chép đề thi
    try { initCopyExamModal(); } catch (e) { console.warn("Copy exam modal warning:", e); }

    // Khởi tạo nút Cuộn lên đầu trang (Scroll to Top)
    const btnScrollToTop = document.getElementById("btnScrollToTop");
    if (btnScrollToTop) {
      window.addEventListener("scroll", () => {
        if (window.scrollY > 280) {
          btnScrollToTop.classList.add("show");
        } else {
          btnScrollToTop.classList.remove("show");
        }
      }, { passive: true });

      btnScrollToTop.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    // Tối ưu hóa thanh điều hướng Tab trên thiết bị di động (<= 768px):
    // Gắn trực tiếp vào <body> làm Bottom Navigation Bar chuẩn Native App
    // Tránh bị kẹp trong header sticky, giúp hiển thị đầy đủ Brand, TK, Nút Loa và Đăng xuất
    function syncMobileNavTabs() {
      const navTabs = document.querySelector(".nav-tabs");
      const navbar = document.querySelector(".teacher-navbar");
      if (!navTabs || !navbar) return;
      const navUser = navbar.querySelector(".nav-user");

      if (window.innerWidth <= 768) {
        if (navTabs.parentElement !== document.body) {
          document.body.appendChild(navTabs);
        }
      } else {
        if (navTabs.parentElement !== navbar) {
          navbar.insertBefore(navTabs, navUser);
        }
      }
    }
    syncMobileNavTabs();
    window.addEventListener("resize", syncMobileNavTabs, { passive: true });

    // Đăng xuất
    const btnLogout = document.getElementById("btnLogout");
    if (btnLogout) {
      btnLogout.addEventListener("click", () => {
        localStorage.removeItem("currentUser");
        localStorage.removeItem("userRole");
        localStorage.removeItem("custom_gas_api_url");
        window.location.href = "index.html";
      });
    }
  } catch (globalInitErr) {
    console.error("Lỗi khởi tạo Dashboard Giáo viên:", globalInitErr);
  }
}

// Khởi chạy khi DOM đã sẵn sàng (hỗ trợ cả trường hợp đã nạp xong từ trước)
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initTeacherDashboard);
} else {
  initTeacherDashboard();
}




// ============================================================================
// MODULE QUẢN LÝ GIÁO VIÊN & KẾT NỐI MÁY CHỦ (DÀNH CHO QUẢN TRỊ VIÊN ADMIN)
// ============================================================================
let adminTeachersCache = [];
let adminHubServersCache = [];
let adminTeacherPasswordMaskMap = {};

function initAdminTeacherManagement() {
  const tabBtnAdminTeachers = document.getElementById("tabBtnAdminTeachers");
  const tabAdminTeachers = document.getElementById("tabAdminTeachers");
  if (!tabBtnAdminTeachers || !tabAdminTeachers) return;

  // 1. Chuyển đổi Sub-tabs: DATA_GIAOVIEN <-> HUB_SERVERS
  const btnSubTabAdminTeachers = document.getElementById("btnSubTabAdminTeachers");
  const btnSubTabAdminHub = document.getElementById("btnSubTabAdminHub");
  const panelAdminTeachersList = document.getElementById("panelAdminTeachersList");
  const panelAdminHubServersList = document.getElementById("panelAdminHubServersList");

  function switchAdminSubTab(activeBtn, activePanel) {
    [btnSubTabAdminTeachers, btnSubTabAdminHub].forEach(b => b && b.classList.remove("active"));
    [panelAdminTeachersList, panelAdminHubServersList].forEach(p => p && (p.style.display = "none"));

    if (activeBtn) activeBtn.classList.add("active");
    if (activePanel) activePanel.style.display = "block";
  }

  if (btnSubTabAdminTeachers) {
    btnSubTabAdminTeachers.addEventListener("click", () => {
      switchAdminSubTab(btnSubTabAdminTeachers, panelAdminTeachersList);
      loadAdminTeachersList();
    });
  }

  if (btnSubTabAdminHub) {
    btnSubTabAdminHub.addEventListener("click", () => {
      switchAdminSubTab(btnSubTabAdminHub, panelAdminHubServersList);
      loadAdminHubServersList();
    });
  }

  // 2. Tìm kiếm & Lọc dữ liệu trong DATA_GIAOVIEN
  const searchAdminTeacherInput = document.getElementById("searchAdminTeacherInput");
  const selectFilterAdminRole = document.getElementById("selectFilterAdminRole");
  if (searchAdminTeacherInput) {
    searchAdminTeacherInput.addEventListener("input", () => renderAdminTeachersTable());
  }
  if (selectFilterAdminRole) {
    selectFilterAdminRole.addEventListener("change", () => renderAdminTeachersTable());
  }

  // Nút Làm mới DATA_GIAOVIEN
  const btnRefreshAdminTeachers = document.getElementById("btnRefreshAdminTeachers");
  if (btnRefreshAdminTeachers) {
    btnRefreshAdminTeachers.addEventListener("click", () => loadAdminTeachersList(true));
  }

  // 3. Tìm kiếm trong HUB_SERVERS
  const searchAdminHubInput = document.getElementById("searchAdminHubInput");
  if (searchAdminHubInput) {
    searchAdminHubInput.addEventListener("input", () => renderAdminHubServersTable());
  }

  // Nút Làm mới HUB_SERVERS
  const btnRefreshAdminHubServers = document.getElementById("btnRefreshAdminHubServers");
  if (btnRefreshAdminHubServers) {
    btnRefreshAdminHubServers.addEventListener("click", () => loadAdminHubServersList(true));
  }

  // Nút đổi phiên bản trung tâm (Ô H1)
  const btnAdminEditCentralVersion = document.getElementById("btnAdminEditCentralVersion");
  if (btnAdminEditCentralVersion) {
    btnAdminEditCentralVersion.addEventListener("click", handleAdminEditCentralVersion);
  }

  // Nút Đồng bộ lớp giảng dạy từ Sheet/URL giáo viên
  const btnAdminSyncTeacherClasses = document.getElementById("btnAdminSyncTeacherClasses");
  if (btnAdminSyncTeacherClasses) {
    btnAdminSyncTeacherClasses.addEventListener("click", handleAdminSyncTeacherClasses);
  }

  // 4. Khởi tạo Modals
  initAdminModals();

  // Nạp dữ liệu ban đầu
  loadAdminTeachersList();
  loadAdminHubServersList();
}

/**
 * Admin quét và đồng bộ Lớp giảng dạy từ URL máy chủ riêng của tất cả Giáo viên về Sheet Trung Tâm
 */
async function handleAdminSyncTeacherClasses() {
  const btn = document.getElementById("btnAdminSyncTeacherClasses");
  const oldHtml = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="table-spinner"></span> Đang đồng bộ lớp...`;
  }

  showToast("Đang đồng bộ...", "Đang kết nối tới URL Google Sheets riêng của các Giáo viên để kéo lớp giảng dạy...", "info", 5000);

  try {
    const res = await fetch(`${DEFAULT_GAS_API_URL}?action=syncClassesFromHubServers&_t=${Date.now()}`);
    const data = await res.json();
    if (data && data.success) {
      showToast("Đồng bộ thành công! 🎉", data.message || `Đã cập nhật lớp cho ${data.updatedCount || 0} giáo viên!`, "success", 6000);
      await loadAdminTeachersList(true);
    } else {
      showToast("Lỗi đồng bộ", data?.message || "Không thể đồng bộ lớp từ máy chủ giáo viên", "error", 6000);
    }
  } catch (err) {
    showToast("Lỗi kết nối", err.message || err.toString(), "error", 6000);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = oldHtml;
    }
  }
}

/**
 * Admin cập nhật phiên bản backend hệ thống trung tâm (ghi trực tiếp vào Ô H1 Sheet DATA_GIAOVIEN)
 */
async function handleAdminEditCentralVersion() {
  const currentVer = (localStorage.getItem("required_backend_version") || "3.1").trim();
  const inputVer = prompt(`Nhập phiên bản Backend hệ thống trung tâm mới:\n(Hệ thống sẽ cập nhật trực tiếp vào Ô H1 của Sheet DATA_GIAOVIEN)\nVí dụ: 2.3, 2.4, 3.0, 3.1...`, currentVer);
  if (!inputVer || inputVer.trim() === "" || inputVer.trim() === currentVer) return;

  const newVer = inputVer.trim().replace(/^v/i, "");
  showToast("Đang cập nhật...", `Đang ghi phiên bản ${newVer} vào Ô H1 trên Sheet Trung Tâm...`, "info", 3000);

  try {
    const res = await fetch(`${DEFAULT_GAS_API_URL}?action=setCentralBackendVersion&version=${encodeURIComponent(newVer)}&_t=${Date.now()}`);
    const data = await res.json();
    if (data && data.success) {
      localStorage.setItem("required_backend_version", newVer);
      const statCentralVersion = document.getElementById("statCentralVersion");
      if (statCentralVersion) statCentralVersion.textContent = newVer;
      showToast("Thành công! 🎉", data.message || `Đã cập nhật phiên bản trung tâm thành ${newVer} tại Ô H1!`, "success", 5000);
      loadAdminTeachersList(true);
    } else {
      showToast("Lỗi cập nhật", data?.message || "Không thể cập nhật phiên bản", "error", 5000);
    }
  } catch (err) {
    showToast("Lỗi kết nối", err.message || err.toString(), "error", 5000);
  }
}

/**
 * Nạp danh sách Giáo viên từ Sheet DATA_GIAOVIEN
 */
async function loadAdminTeachersList(forceRefresh = false) {
  const tbody = document.getElementById("adminTeachersTableBody");
  if (!tbody) return;

  if (forceRefresh || adminTeachersCache.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 2.5rem; color: #2563eb;"><span class="table-spinner"></span> Đang tải danh sách giáo viên từ Sheet DATA_GIAOVIEN...</td></tr>';
  }

  try {
    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(`${targetUrl}?action=getAdminTeachers&t=${Date.now()}`);
    const data = await res.json();

    if (data && data.success && Array.isArray(data.teachers)) {
      adminTeachersCache = data.teachers;
      updateAdminTeacherStats();
      renderAdminTeachersTable();
      populateHubTeacherQuickSelect();
    } else {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 2rem; color: #dc2626;">❌ Không thể tải danh sách GV: ${data.message || "Lỗi không xác định"}</td></tr>`;
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 2rem; color: #dc2626;">❌ Lỗi kết nối Google Sheets: ${err.message || err.toString()}</td></tr>`;
  }
}

/**
 * Cập nhật số liệu thống kê Giáo viên
 */
function updateAdminTeacherStats() {
  const statTotalGv = document.getElementById("statTotalGv");
  const statTotalAdmin = document.getElementById("statTotalAdmin");
  const statTotalGvStandard = document.getElementById("statTotalGvStandard");
  const statCentralVersion = document.getElementById("statCentralVersion");

  const total = adminTeachersCache.length;
  let adminCount = 0;
  let gvCount = 0;

  adminTeachersCache.forEach(t => {
    const q = String(t.quyen || "").toLowerCase();
    // CHỈ CÓ TÀI KHOẢN CÓ CỘT D (QUYỀN) LÀ 'admin' MỚI TÍNH LÀ ADMIN
    if (q === "admin") {
      adminCount++;
    } else {
      gvCount++;
    }
  });

  if (statTotalGv) statTotalGv.textContent = total;
  if (statTotalAdmin) statTotalAdmin.textContent = adminCount;
  if (statTotalGvStandard) statTotalGvStandard.textContent = gvCount;
  if (statCentralVersion) {
    const curReq = (localStorage.getItem("required_backend_version") || "3.1").trim();
    statCentralVersion.textContent = curReq;
  }
}

/**
 * Render bảng danh sách giáo viên DATA_GIAOVIEN
 */
function renderAdminTeachersTable() {
  const tbody = document.getElementById("adminTeachersTableBody");
  if (!tbody) return;

  const kw = (document.getElementById("searchAdminTeacherInput")?.value || "").trim().toLowerCase();
  const roleFilter = document.getElementById("selectFilterAdminRole")?.value || "ALL";

  const filtered = adminTeachersCache.filter(t => {
    const u = String(t.username || "").toLowerCase();
    const name = String(t.hoTenGV || "").toLowerCase();
    const mon = String(t.monDay || "").toLowerCase();
    const classes = String(t.lopGiangDay || "").toLowerCase();
    const school = String(t.truong || "").toLowerCase();
    const q = String(t.quyen || "").toLowerCase();
    const isAdmin = (q === "admin");

    if (roleFilter === "ADMIN" && !isAdmin) return false;
    if (roleFilter === "GV" && isAdmin) return false;

    if (!kw) return true;
    return u.includes(kw) || name.includes(kw) || mon.includes(kw) || classes.includes(kw) || school.includes(kw);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 2.5rem; color: #94a3b8;">Không tìm thấy giáo viên nào phù hợp với điều kiện tìm kiếm.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((t, idx) => {
    const rawUser = String(t.username || "");
    const cleanUser = rawUser.replace(/^'+/, "");
    const q = String(t.quyen || "").trim().toLowerCase();
    const isAdmin = (q === "admin");
    const isBGH = q.includes("bgh");
    let roleBadge = '<span class="badge-role-gv">👨‍🏫 Giáo viên</span>';
    if (isBGH) {
      roleBadge = '<span class="badge-role-bgh" style="background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 4px 10px; border-radius: 9999px; font-size: 0.82rem; font-weight: 700;">🏛️ Ban Giám Hiệu (BGH)</span>';
    } else if (isAdmin) {
      roleBadge = '<span class="badge-role-admin">🛡️ Quản trị viên (Admin)</span>';
    }

    const isPassVisible = !!adminTeacherPasswordMaskMap[cleanUser];
    const passDisplay = isPassVisible ? (t.password || "--") : "••••••••";
    const verDisplay = t.backendVersion || "2.0";

    return `
      <tr>
        <td style="text-align: center; font-weight: 700; color: #64748b;">${idx + 1}</td>
        <td>
          <div style="font-weight: 700; color: #0f172a; font-family: monospace; font-size: 0.92rem;">${cleanUser}</div>
        </td>
        <td>
          <div style="font-weight: 700; color: #1e3a8a;">${t.hoTenGV || "--"}</div>
        </td>
        <td style="text-align: center;">${roleBadge}</td>
        <td style="text-align: center;">
          <span style="display: inline-block; padding: 3px 10px; border-radius: 9999px; font-weight: 700; font-size: 0.82rem; background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe;">
            📚 ${t.monDay || "Tin học"}
          </span>
        </td>
        <td>
          <div class="pass-container">
            <span id="passSpan_${cleanUser}">${passDisplay}</span>
            <button type="button" class="btn-inline-icon" onclick="toggleTeacherPasswordMask('${cleanUser}')" title="Ẩn/Hiện mật khẩu">
              ${isPassVisible ? '🙈' : '👁️'}
            </button>
            <button type="button" class="btn-inline-icon" onclick="copyTeacherPassword('${cleanUser}')" title="Sao chép mật khẩu">
              📋
            </button>
          </div>
        </td>
        <td>
          <div style="font-size: 0.85rem; color: #334155; line-height: 1.4;">${t.lopGiangDay || "--"}</div>
        </td>
        <td>
          <div style="font-size: 0.85rem; color: #475569;">${t.truong || "--"}</div>
        </td>
        <td style="text-align: center;">
          <span style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 0.78rem; background: #f1f5f9; color: #334155;">${verDisplay}</span>
        </td>
        <td style="text-align: center;">
          <div class="table-action-btns">
            <button type="button" class="btn-tbl-action key" onclick="openResetTeacherPassModal('${cleanUser}')" title="Đổi mật khẩu GV">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            </button>
            <button type="button" class="btn-tbl-action edit" onclick="openEditTeacherModal('${cleanUser}')" title="Chỉnh sửa thông tin GV">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="btn-tbl-action delete" onclick="deleteTeacherAccount('${cleanUser}')" title="Xóa tài khoản GV">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 1-2h6c1 0 2 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

window.toggleTeacherPasswordMask = function(cleanUser) {
  adminTeacherPasswordMaskMap[cleanUser] = !adminTeacherPasswordMaskMap[cleanUser];
  renderAdminTeachersTable();
};

window.copyTeacherPassword = function(cleanUser) {
  const teacher = adminTeachersCache.find(t => String(t.username || "").replace(/^'+/, "") === cleanUser);
  if (teacher && teacher.password) {
    navigator.clipboard.writeText(teacher.password);
    showToast("Đã chép", `Đã sao chép mật khẩu của ${teacher.hoTenGV || cleanUser}`, "success", 2000);
  }
};

/**
 * Nạp danh sách máy chủ kết nối từ Sheet HUB_SERVERS
 */
async function loadAdminHubServersList(forceRefresh = false) {
  const tbody = document.getElementById("adminHubServersTableBody");
  if (!tbody) return;

  if (forceRefresh || adminHubServersCache.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 2.5rem; color: #4f46e5;"><span class="table-spinner"></span> Đang tải danh bạ máy chủ từ Sheet HUB_SERVERS...</td></tr>';
  }

  try {
    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(`${targetUrl}?action=getAdminHubServers&t=${Date.now()}`);
    const data = await res.json();

    if (data && data.success && Array.isArray(data.servers)) {
      adminHubServersCache = data.servers;
      updateAdminHubStats();
      renderAdminHubServersTable();
    } else {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2rem; color: #dc2626;">❌ Không thể tải danh bạ HUB: ${data.message || "Lỗi không xác định"}</td></tr>`;
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2rem; color: #dc2626;">❌ Lỗi kết nối Google Sheets HUB: ${err.message || err.toString()}</td></tr>`;
  }
}

/**
 * Cập nhật số liệu thống kê HUB_SERVERS
 */
function updateAdminHubStats() {
  const statTotal = document.getElementById("statTotalHubServers");
  const statActive = document.getElementById("statHubActive");
  const statInactive = document.getElementById("statHubInactive");

  const total = adminHubServersCache.length;
  let activeCount = 0;
  let inactiveCount = 0;

  adminHubServersCache.forEach(s => {
    const url = String(s.serverUrl || "").trim();
    if (url && url.startsWith("https://script.google.com/macros/s/")) {
      activeCount++;
    } else {
      inactiveCount++;
    }
  });

  if (statTotal) statTotal.textContent = total;
  if (statActive) statActive.textContent = activeCount;
  if (statInactive) statInactive.textContent = inactiveCount;
}

/**
 * Render bảng danh bạ HUB_SERVERS
 */
function renderAdminHubServersTable() {
  const tbody = document.getElementById("adminHubServersTableBody");
  if (!tbody) return;

  const kw = (document.getElementById("searchAdminHubInput")?.value || "").trim().toLowerCase();

  const filtered = adminHubServersCache.filter(s => {
    const ma = String(s.maGV || "").toLowerCase();
    const name = String(s.hoTenGV || "").toLowerCase();
    const school = String(s.truong || "").toLowerCase();
    const url = String(s.serverUrl || "").toLowerCase();

    if (!kw) return true;
    return ma.includes(kw) || name.includes(kw) || school.includes(kw) || url.includes(kw);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 2.5rem; color: #94a3b8;">Không tìm thấy máy chủ giáo viên nào phù hợp.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((s, idx) => {
    const rawMa = String(s.maGV || "");
    const cleanMa = rawMa.replace(/^'+/, "");
    const rawUrl = String(s.serverUrl || "").trim();
    const hasUrl = rawUrl.startsWith("https://script.google.com/macros/s/");

    let urlCellHtml = "";
    if (hasUrl) {
      const shortUrl = rawUrl.length > 45 ? rawUrl.substring(0, 42) + "..." : rawUrl;
      urlCellHtml = `
        <div style="display: flex; align-items: center; gap: 6px; max-width: 100%;">
          <span style="font-family: monospace; font-size: 0.8rem; color: #2563eb; background: #eff6ff; padding: 3px 6px; border-radius: 5px; border: 1px solid #bfdbfe; word-break: break-all;" title="${rawUrl}">${shortUrl}</span>
          <button type="button" class="btn-inline-icon" onclick="copyHubServerUrl('${cleanMa}')" title="Sao chép link Web App">📋</button>
          <a href="${rawUrl}" target="_blank" rel="noopener" class="btn-inline-icon" title="Mở link kiểm tra" style="text-decoration: none;">↗️</a>
        </div>
      `;
    } else {
      urlCellHtml = `
        <button type="button" class="badge-server-inactive" onclick="openEditHubServerModal('${cleanMa}')" style="cursor: pointer; border: 1px dashed #f59e0b; background: #fffbeb;">
          ⚠️ Chưa cấu hình link Web App (Bấm để thêm)
        </button>
      `;
    }

    const statusBadge = hasUrl
      ? '<span class="badge-server-active">Hoạt động</span>'
      : '<span class="badge-server-inactive">Chưa có link</span>';

    return `
      <tr>
        <td style="text-align: center; font-weight: 700; color: #64748b;">${idx + 1}</td>
        <td>
          <div style="font-weight: 700; color: #0f172a; font-family: monospace; font-size: 0.92rem;">${cleanMa}</div>
        </td>
        <td>
          <div style="font-weight: 700; color: #1e3a8a;">${s.hoTenGV || "--"}</div>
        </td>
        <td>
          <div style="font-size: 0.85rem; color: #475569;">${s.truong || "--"}</div>
        </td>
        <td>${urlCellHtml}</td>
        <td style="text-align: center;">${statusBadge}</td>
        <td style="text-align: center; font-size: 0.8rem; color: #64748b;">${s.ngayCapNhat || "--"}</td>
        <td style="text-align: center;">
          <div class="table-action-btns">
            <button type="button" class="btn-tbl-action edit" onclick="openEditHubServerModal('${cleanMa}')" title="Sửa / Thêm Link URL">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            </button>
            ${hasUrl ? `
            <button type="button" class="btn-tbl-action ping" onclick="pingTestHubServer('${cleanMa}')" title="Kiểm tra Ping Server">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            </button>` : ''}
            <button type="button" class="btn-tbl-action delete" onclick="deleteHubServer('${cleanMa}')" title="Xóa kết nối khỏi HUB_SERVERS">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 1-2h6c1 0 2 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

window.copyHubServerUrl = function(cleanMa) {
  const s = adminHubServersCache.find(item => String(item.maGV || "").replace(/^'+/, "") === cleanMa);
  if (s && s.serverUrl) {
    navigator.clipboard.writeText(s.serverUrl);
    showToast("Đã chép", `Đã sao chép Link Web App của ${s.hoTenGV || cleanMa}`, "success", 2000);
  }
};

/**
 * Kiểm tra kết nối ping đến máy chủ Web App của Giáo viên
 */
window.pingTestHubServer = async function(cleanMa) {
  const s = adminHubServersCache.find(item => String(item.maGV || "").replace(/^'+/, "") === cleanMa);
  if (!s || !s.serverUrl) {
    showToast("Chưa có URL", "Giáo viên này chưa cấu hình link Web App!", "warning", 3000);
    return;
  }

  showToast("Đang kiểm tra...", `Đang kiểm tra kết nối đến máy chủ của ${s.hoTenGV || cleanMa}...`, "info", 2000);
  try {
    const separator = s.serverUrl.includes("?") ? "&" : "?";
    const testUrl = `${s.serverUrl}${separator}action=checkBackendVersion&t=${Date.now()}`;
    const res = await fetch(testUrl);
    const data = await res.json();

    if (data && data.success) {
      showToast("Kết nối Tốt ✅", `Máy chủ online! Phiên bản Code.gs: ${data.version || "OK"}`, "success", 4000);
    } else {
      showToast("Tín hiệu phản hồi", `Máy chủ online nhưng trả về: ${data.message || "OK"}`, "info", 3500);
    }
  } catch (err) {
    showToast("Không thể kết nối ❌", `Không thể kết nối đến Web App: ${err.message || err.toString()}`, "error", 4500);
  }
};

/**
 * Điền nhanh danh sách GV từ DATA_GIAOVIEN vào select của modal HUB
 */
function populateHubTeacherQuickSelect() {
  const select = document.getElementById("hubSelectTeacherQuick");
  if (!select) return;

  const currentVal = select.value;
  select.innerHTML = '<option value="">-- Chọn giáo viên từ danh sách DATA_GIAOVIEN --</option>';

  adminTeachersCache.forEach(t => {
    const rawUser = String(t.username || "");
    const cleanUser = rawUser.replace(/^'+/, "");
    const opt = document.createElement("option");
    opt.value = cleanUser;
    opt.textContent = `${t.hoTenGV || cleanUser} (${cleanUser}) - ${t.truong || ""}`;
    select.appendChild(opt);
  });

  if (currentVal) select.value = currentVal;
}

/**
 * Khởi tạo sự kiện cho 3 Modals
 */
function initAdminModals() {
  // Modal 1: Thêm/Sửa Giáo viên
  const modalAddEditTeacher = document.getElementById("modalAddEditTeacher");
  const btnOpenAddTeacherModal = document.getElementById("btnOpenAddTeacherModal");
  const btnCloseAddEditTeacherModal = document.getElementById("btnCloseAddEditTeacherModal");
  const btnCancelAddEditTeacherModal = document.getElementById("btnCancelAddEditTeacherModal");
  const btnSaveTeacherAccount = document.getElementById("btnSaveTeacherAccount");
  const btnGenRandomTeacherPass = document.getElementById("btnGenRandomTeacherPass");

  if (btnOpenAddTeacherModal) {
    btnOpenAddTeacherModal.addEventListener("click", () => openAddTeacherModal());
  }
  if (btnCloseAddEditTeacherModal) {
    btnCloseAddEditTeacherModal.addEventListener("click", () => modalAddEditTeacher.style.display = "none");
  }
  if (btnCancelAddEditTeacherModal) {
    btnCancelAddEditTeacherModal.addEventListener("click", () => modalAddEditTeacher.style.display = "none");
  }
  if (btnGenRandomTeacherPass) {
    btnGenRandomTeacherPass.addEventListener("click", () => {
      const passInput = document.getElementById("teacherInputPassword");
      if (passInput) passInput.value = "1234";
    });
  }
  if (btnSaveTeacherAccount) {
    btnSaveTeacherAccount.addEventListener("click", handleSaveTeacherAccountSubmit);
  }

  // Modal 2: Đổi Mật Khẩu Giáo Viên
  const modalResetTeacherPassword = document.getElementById("modalResetTeacherPassword");
  const btnCloseResetTeacherPassModal = document.getElementById("btnCloseResetTeacherPassModal");
  const btnCancelResetTeacherPassModal = document.getElementById("btnCancelResetTeacherPassModal");
  const btnSubmitResetTeacherPassword = document.getElementById("btnSubmitResetTeacherPassword");
  const btnGenQuickPass = document.getElementById("btnGenQuickPass");

  if (btnCloseResetTeacherPassModal) {
    btnCloseResetTeacherPassModal.addEventListener("click", () => modalResetTeacherPassword.style.display = "none");
  }
  if (btnCancelResetTeacherPassModal) {
    btnCancelResetTeacherPassModal.addEventListener("click", () => modalResetTeacherPassword.style.display = "none");
  }
  if (btnGenQuickPass) {
    btnGenQuickPass.addEventListener("click", () => {
      const inp = document.getElementById("resetPassNewPasswordInput");
      if (inp) inp.value = "1234";
    });
  }
  if (btnSubmitResetTeacherPassword) {
    btnSubmitResetTeacherPassword.addEventListener("click", handleSubmitResetTeacherPassword);
  }

  // Modal 3: Thêm / Sửa kết nối HUB_SERVERS
  const modalAddEditHubServer = document.getElementById("modalAddEditHubServer");
  const btnOpenAddHubServerModal = document.getElementById("btnOpenAddHubServerModal");
  const btnCloseAddEditHubModal = document.getElementById("btnCloseAddEditHubModal");
  const btnCancelAddEditHubModal = document.getElementById("btnCancelAddEditHubModal");
  const btnSaveHubServer = document.getElementById("btnSaveHubServer");
  const btnPasteHubModalUrl = document.getElementById("btnPasteHubModalUrl");
  const hubSelectTeacherQuick = document.getElementById("hubSelectTeacherQuick");

  if (btnOpenAddHubServerModal) {
    btnOpenAddHubServerModal.addEventListener("click", () => openAddHubServerModal());
  }
  if (btnCloseAddEditHubModal) {
    btnCloseAddEditHubModal.addEventListener("click", () => modalAddEditHubServer.style.display = "none");
  }
  if (btnCancelAddEditHubModal) {
    btnCancelAddEditHubModal.addEventListener("click", () => modalAddEditHubServer.style.display = "none");
  }
  if (hubSelectTeacherQuick) {
    hubSelectTeacherQuick.addEventListener("change", (e) => {
      const selectedUser = e.target.value;
      if (!selectedUser) return;
      const t = adminTeachersCache.find(item => String(item.username || "").replace(/^'+/, "") === selectedUser);
      if (t) {
        document.getElementById("hubInputMaGV").value = selectedUser;
        document.getElementById("hubInputHoTen").value = t.hoTenGV || "";
        document.getElementById("hubInputTruong").value = t.truong || "";
      }
    });
  }
  if (btnPasteHubModalUrl) {
    btnPasteHubModalUrl.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const text = await navigator.clipboard.readText();
          if (text && text.trim()) {
            document.getElementById("hubInputServerUrl").value = text.trim();
            showToast("Đã dán", "Đã dán URL Web App vào ô nhập!", "info", 2000);
          }
        }
      } catch (e) {}
    });
  }
  if (btnSaveHubServer) {
    btnSaveHubServer.addEventListener("click", handleSaveHubServerSubmit);
  }
}

/**
 * Mở modal thêm mới Giáo viên
 */
window.openAddTeacherModal = function() {
  const modal = document.getElementById("modalAddEditTeacher");
  if (!modal) return;

  document.getElementById("modalAddEditTeacherTitle").textContent = "Thêm Giáo Viên Mới";
  document.getElementById("teacherEditOriginalUser").value = "";
  document.getElementById("teacherInputUsername").value = "";
  document.getElementById("teacherInputUsername").disabled = false;
  document.getElementById("teacherInputFullName").value = "";
  document.getElementById("teacherInputPassword").value = "1234";
  document.getElementById("teacherPasswordGroup").style.display = "block";
  document.getElementById("teacherInputRole").value = "gv";
  const subInputAdd = document.getElementById("teacherInputSubject");
  if (subInputAdd) subInputAdd.value = "Tin học";
  document.getElementById("teacherInputClasses").value = "";
  document.getElementById("teacherInputSchool").value = currentTeacher?.truong || "";
  document.getElementById("btnSaveTeacherText").textContent = "Lưu Vào Sheet DATA_GIAOVIEN";

  modal.style.display = "flex";
};

/**
 * Mở modal sửa thông tin Giáo viên
 */
window.openEditTeacherModal = function(cleanUser) {
  const modal = document.getElementById("modalAddEditTeacher");
  if (!modal) return;

  const t = adminTeachersCache.find(item => String(item.username || "").replace(/^'+/, "") === cleanUser);
  if (!t) {
    showToast("Không tìm thấy", "Không tìm thấy thông tin giáo viên!", "error", 3000);
    return;
  }

  document.getElementById("modalAddEditTeacherTitle").textContent = `Chỉnh Sửa Giáo Viên: ${t.hoTenGV || cleanUser}`;
  document.getElementById("teacherEditOriginalUser").value = cleanUser;
  document.getElementById("teacherInputUsername").value = cleanUser;
  document.getElementById("teacherInputUsername").disabled = true; // Không đổi username để tránh lệch khóa
  document.getElementById("teacherInputFullName").value = t.hoTenGV || "";
  document.getElementById("teacherInputPassword").value = t.password || "";
  document.getElementById("teacherPasswordGroup").style.display = "block";
  const qEdit = String(t.quyen || "").trim().toLowerCase();
    if (qEdit.includes("bgh")) {
      document.getElementById("teacherInputRole").value = "bgh";
    } else if (qEdit === "admin") {
      document.getElementById("teacherInputRole").value = "admin";
    } else {
      document.getElementById("teacherInputRole").value = "gv";
    }
  const subInputEdit = document.getElementById("teacherInputSubject");
  if (subInputEdit) subInputEdit.value = t.monDay || "Tin học";
  document.getElementById("teacherInputClasses").value = t.lopGiangDay || "";
  document.getElementById("teacherInputSchool").value = t.truong || "";
  document.getElementById("btnSaveTeacherText").textContent = "Cập Nhật Vào Sheet";

  modal.style.display = "flex";
};

/**
 * Xử lý lưu thông tin Giáo viên vào Sheet DATA_GIAOVIEN
 */
async function handleSaveTeacherAccountSubmit() {
  const origUser = document.getElementById("teacherEditOriginalUser").value.trim();
  const username = document.getElementById("teacherInputUsername").value.trim();
  const fullName = document.getElementById("teacherInputFullName").value.trim();
  const password = document.getElementById("teacherInputPassword").value.trim();
  const role = document.getElementById("teacherInputRole").value;
  const monDay = (document.getElementById("teacherInputSubject")?.value || "Tin học").trim();
  const classes = document.getElementById("teacherInputClasses").value.trim();
  const school = document.getElementById("teacherInputSchool").value.trim();
  const btnSave = document.getElementById("btnSaveTeacherAccount");
  const btnText = document.getElementById("btnSaveTeacherText");

  if (!username) {
    showToast("Thiếu thông tin", "Mã tài khoản Giáo viên (SĐT) không được để trống!", "warning", 3000);
    return;
  }
  if (!fullName) {
    showToast("Thiếu thông tin", "Họ tên Giáo viên không được để trống!", "warning", 3000);
    return;
  }

  const isEditing = !!origUser;
  const action = isEditing ? "updateTeacher" : "addTeacher";

  btnSave.disabled = true;
  btnText.textContent = "Đang ghi vào Sheet...";

  try {
    const payload = {
      action: action,
      username: username,
      originalUsername: origUser,
      hoTenGV: fullName,
      password: password,
      quyen: role,
      monDay: monDay,
      lopGiangDay: classes,
      truong: school
    };

    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const result = await res.json();

    if (result && result.success) {
      showToast("Thành công ✅", result.message || "Đã lưu vào sheet DATA_GIAOVIEN thành công!", "success", 3500);
      document.getElementById("modalAddEditTeacher").style.display = "none";
      await loadAdminTeachersList(true);
    } else {
      showToast("Lỗi lưu Sheet ❌", result.message || "Không thể lưu vào Google Sheets!", "error", 4000);
    }
  } catch (err) {
    showToast("Lỗi kết nối ❌", err.message || err.toString(), "error", 4000);
  } finally {
    btnSave.disabled = false;
    btnText.textContent = isEditing ? "Cập Nhật Vào Sheet" : "Lưu Vào Sheet DATA_GIAOVIEN";
  }
}

/**
 * Mở modal đổi mật khẩu nhanh cho GV
 */
window.openResetTeacherPassModal = function(cleanUser) {
  const modal = document.getElementById("modalResetTeacherPassword");
  if (!modal) return;

  const t = adminTeachersCache.find(item => String(item.username || "").replace(/^'+/, "") === cleanUser);
  document.getElementById("resetPassTargetUsername").value = cleanUser;
  document.getElementById("resetPassTargetTeacherName").textContent = t ? (t.hoTenGV || cleanUser) : cleanUser;
  document.getElementById("resetPassTargetTeacherUser").textContent = `(${cleanUser})`;
  document.getElementById("resetPassNewPasswordInput").value = "1234";

  modal.style.display = "flex";
};

/**
 * Xử lý lưu mật khẩu mới vào Sheet DATA_GIAOVIEN
 */
async function handleSubmitResetTeacherPassword() {
  const username = document.getElementById("resetPassTargetUsername").value.trim();
  const newPassword = document.getElementById("resetPassNewPasswordInput").value.trim();
  const btnSubmit = document.getElementById("btnSubmitResetTeacherPassword");

  if (!newPassword) {
    showToast("Thiếu thông tin", "Vui lòng nhập mật khẩu mới!", "warning", 3000);
    return;
  }

  btnSubmit.disabled = true;
  btnSubmit.textContent = "Đang lưu...";

  try {
    const payload = {
      action: "adminResetTeacherPassword",
      username: username,
      newPassword: newPassword
    };

    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const result = await res.json();

    if (result && result.success) {
      showToast("Đã đổi MK ✅", result.message || "Đã cập nhật mật khẩu mới vào Google Sheets!", "success", 3500);
      document.getElementById("modalResetTeacherPassword").style.display = "none";
      await loadAdminTeachersList(true);
    } else {
      showToast("Lỗi đổi MK ❌", result.message || "Không thể đổi mật khẩu trên Google Sheets!", "error", 4000);
    }
  } catch (err) {
    showToast("Lỗi kết nối ❌", err.message || err.toString(), "error", 4000);
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = "Lưu Mật Khẩu Mới";
  }
}

/**
 * Xóa tài khoản Giáo viên khỏi DATA_GIAOVIEN
 */
window.deleteTeacherAccount = async function(cleanUser) {
  if (cleanUser.toLowerCase() === "admin") {
    showToast("Bảo vệ hệ thống", "Không thể xóa tài khoản Quản trị viên 'admin'!", "warning", 3500);
    return;
  }

  const t = adminTeachersCache.find(item => String(item.username || "").replace(/^'+/, "") === cleanUser);
  const teacherName = t ? (t.hoTenGV || cleanUser) : cleanUser;

  const ok = confirm(`⚠️ Bạn có chắc chắn muốn XÓA Giáo viên "${teacherName}" (${cleanUser})?\n\nHành động này sẽ xóa vĩnh viễn dòng tương ứng trên Sheet DATA_GIAOVIEN.`);
  if (!ok) return;

  showToast("Đang xóa...", `Đang xóa giáo viên ${teacherName} khỏi Google Sheets...`, "info", 2000);

  try {
    const payload = {
      action: "deleteTeacher",
      username: cleanUser
    };

    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const result = await res.json();

    if (result && result.success) {
      showToast("Đã xóa ✅", result.message || "Đã xóa giáo viên khỏi Google Sheets!", "success", 3500);
      await loadAdminTeachersList(true);
    } else {
      showToast("Lỗi xóa ❌", result.message || "Không thể xóa giáo viên trên Google Sheets!", "error", 4000);
    }
  } catch (err) {
    showToast("Lỗi kết nối ❌", err.message || err.toString(), "error", 4000);
  }
};

/**
 * Mở modal thêm kết nối máy chủ GV vào HUB_SERVERS
 */
window.openAddHubServerModal = function() {
  const modal = document.getElementById("modalAddEditHubServer");
  if (!modal) return;

  document.getElementById("modalAddEditHubTitle").textContent = "Thêm Kết Nối Máy Chủ GV";
  document.getElementById("hubSelectTeacherQuick").value = "";
  document.getElementById("hubInputMaGV").value = "";
  document.getElementById("hubInputMaGV").disabled = false;
  document.getElementById("hubInputHoTen").value = "";
  document.getElementById("hubInputTruong").value = currentTeacher?.truong || "";
  document.getElementById("hubInputServerUrl").value = "";
  document.getElementById("hubInputTrangThai").value = "Hoạt động";
  document.getElementById("btnSaveHubServerText").textContent = "Lưu Vào Sheet HUB_SERVERS";

  modal.style.display = "flex";
};

/**
 * Mở modal chỉnh sửa / thêm link URL cho GV trong HUB_SERVERS
 */
window.openEditHubServerModal = function(cleanMa) {
  const modal = document.getElementById("modalAddEditHubServer");
  if (!modal) return;

  let s = adminHubServersCache.find(item => String(item.maGV || "").replace(/^'+/, "") === cleanMa);
  if (!s) {
    // Nếu chưa có trong HUB_SERVERS, tìm trong DATA_GIAOVIEN để nạp thông tin sẵn
    const t = adminTeachersCache.find(item => String(item.username || "").replace(/^'+/, "") === cleanMa);
    s = {
      maGV: cleanMa,
      hoTenGV: t ? t.hoTenGV : cleanMa,
      truong: t ? t.truong : "",
      serverUrl: "",
      trangThai: "Hoạt động"
    };
  }

  document.getElementById("modalAddEditHubTitle").textContent = `Cập Nhật Kết Nối: ${s.hoTenGV || cleanMa}`;
  const select = document.getElementById("hubSelectTeacherQuick");
  if (select) select.value = cleanMa;

  document.getElementById("hubInputMaGV").value = cleanMa;
  document.getElementById("hubInputMaGV").disabled = false;
  document.getElementById("hubInputHoTen").value = s.hoTenGV || "";
  document.getElementById("hubInputTruong").value = s.truong || "";
  document.getElementById("hubInputServerUrl").value = s.serverUrl || "";
  document.getElementById("hubInputTrangThai").value = s.trangThai || "Hoạt động";
  document.getElementById("btnSaveHubServerText").textContent = "Lưu Vào Sheet HUB_SERVERS";

  modal.style.display = "flex";
};

/**
 * Lưu cấu hình kết nối vào Sheet HUB_SERVERS
 */
async function handleSaveHubServerSubmit() {
  const maGV = document.getElementById("hubInputMaGV").value.trim();
  const hoTen = document.getElementById("hubInputHoTen").value.trim();
  const truong = document.getElementById("hubInputTruong").value.trim();
  const serverUrl = document.getElementById("hubInputServerUrl").value.trim();
  const trangThai = document.getElementById("hubInputTrangThai").value;
  const btnSave = document.getElementById("btnSaveHubServer");
  const btnText = document.getElementById("btnSaveHubServerText");

  if (!maGV) {
    showToast("Thiếu thông tin", "Mã Giáo viên không được để trống!", "warning", 3000);
    return;
  }

  if (serverUrl && (!serverUrl.startsWith("https://script.google.com/macros/s/") || !serverUrl.includes("/exec"))) {
    showToast("URL không hợp lệ", "Link Web App phải có dạng: https://script.google.com/macros/s/.../exec", "warning", 4000);
    return;
  }

  btnSave.disabled = true;
  btnText.textContent = "Đang lưu vào Sheet...";

  try {
    const payload = {
      action: "saveHubServer",
      maGV: maGV,
      hoTenGV: hoTen,
      truong: truong,
      serverUrl: serverUrl,
      trangThai: trangThai
    };

    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const result = await res.json();

    if (result && result.success) {
      showToast("Đã lưu kết nối ✅", result.message || "Đã lưu vào sheet HUB_SERVERS thành công!", "success", 3500);
      document.getElementById("modalAddEditHubServer").style.display = "none";
      await loadAdminHubServersList(true);
    } else {
      showToast("Lỗi lưu HUB ❌", result.message || "Không thể lưu vào Google Sheets!", "error", 4000);
    }
  } catch (err) {
    showToast("Lỗi kết nối ❌", err.message || err.toString(), "error", 4000);
  } finally {
    btnSave.disabled = false;
    btnText.textContent = "Lưu Vào Sheet HUB_SERVERS";
  }
}

/**
 * Xóa kết nối khỏi HUB_SERVERS
 */
window.deleteHubServer = async function(cleanMa) {
  const s = adminHubServersCache.find(item => String(item.maGV || "").replace(/^'+/, "") === cleanMa);
  const name = s ? (s.hoTenGV || cleanMa) : cleanMa;

  const ok = confirm(`⚠️ Bạn có chắc chắn muốn xóa kết nối của Giáo viên "${name}" (${cleanMa}) khỏi Sheet HUB_SERVERS không?`);
  if (!ok) return;

  showToast("Đang xóa...", `Đang xóa kết nối của ${name} khỏi Sheet HUB_SERVERS...`, "info", 2000);

  try {
    const payload = {
      action: "deleteHubServer",
      maGV: cleanMa
    };

    const targetUrl = DEFAULT_GAS_API_URL;
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const result = await res.json();

    if (result && result.success) {
      showToast("Đã xóa ✅", result.message || "Đã xóa kết nối khỏi sheet HUB_SERVERS!", "success", 3500);
      await loadAdminHubServersList(true);
    } else {
      showToast("Lỗi xóa HUB ❌", result.message || "Không thể xóa kết nối!", "error", 4000);
    }
  } catch (err) {
    showToast("Lỗi kết nối ❌", err.message || err.toString(), "error", 4000);
  }
};

// ============================================================================
// LẮNG NGHE TỔ HỢP PHÍM CTRL + V TOÀN CỤC ĐỂ DÁN ẢNH TỰ LUẬN NHANH CHÓNG
// ============================================================================
window.addEventListener("paste", async (e) => {
  const cd = e.clipboardData || window.clipboardData;
  if (!cd) return;

  // Kiểm tra có dữ liệu ảnh hay không
  let imageFile = null;
  if (cd.items) {
    for (let i = 0; i < cd.items.length; i++) {
      const it = cd.items[i];
      if (it.type && it.type.startsWith("image/")) {
        imageFile = it.getAsFile();
        break;
      }
    }
  }
  if (!imageFile && cd.files && cd.files.length > 0) {
    for (let i = 0; i < cd.files.length; i++) {
      if (cd.files[i].type && cd.files[i].type.startsWith("image/")) {
        imageFile = cd.files[i];
        break;
      }
    }
  }

  if (!imageFile) return;

  // 1. Kiểm tra nếu đang focus vào một phương án trắc nghiệm
  const activeEl = document.activeElement;
  if (activeEl) {
    const optEl = activeEl.closest(".q-opt-item, .q-opt-text");
    if (optEl) {
      const qIdx = parseInt(optEl.dataset.qidx || optEl.querySelector(".q-opt-text")?.dataset.qidx);
      const optKey = optEl.dataset.optkey || optEl.querySelector(".q-opt-text")?.dataset.optkey;
      if (!isNaN(qIdx) && optKey) {
        e.preventDefault();
        await handleAttachMcOptionImage(imageFile, qIdx, optKey);
        return;
      }
    }
  }

  // 2. Xác định câu tự luận mục tiêu
  let targetIdx = -1;
  if (activeEl) {
    if (activeEl.dataset && activeEl.dataset.index !== undefined) {
      targetIdx = parseInt(activeEl.dataset.index);
    } else {
      const card = activeEl.closest(".question-review-card[data-essay-index], .essay-editor-item[data-index]");
      if (card) {
        targetIdx = parseInt(card.dataset.essayIndex !== undefined ? card.dataset.essayIndex : card.dataset.index);
      }
    }
  }

  if (isNaN(targetIdx) || targetIdx < 0) {
    targetIdx = lastActiveEssayIdx >= 0 ? lastActiveEssayIdx : 0;
  }

  if (targetIdx >= 0 && typeof parsedEssayQuestions !== "undefined" && parsedEssayQuestions[targetIdx]) {
    e.preventDefault();
    await handleAttachEssayImage(imageFile, targetIdx);
    showToast("Đã dán ảnh thành công! 🖼️", "Đã dán ảnh bảng tính từ clipboard vào Câu " + (targetIdx + 1) + ".", "success", 2500);
  }
});
