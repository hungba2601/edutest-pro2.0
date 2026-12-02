
/**
 * Đọc chuỗi JSON đề thi hoàn chỉnh (tự động nối các cột nếu chuỗi vượt quá 45,000 ký tự)
 */
function readFullExamJson(row, jsonCol) {
  if (!row || jsonCol < 0 || jsonCol >= row.length) return "";
  let full = String(row[jsonCol] || "");
  for (let c = jsonCol + 1; c < row.length; c++) {
    const val = String(row[c] || "");
    if (!val) break;
    full += val;
  }
  return full;
}

/**
 * Ghi chuỗi JSON đề thi vào Sheet (tự động chia nhỏ qua nhiều cột nếu chuỗi dài hơn 45,000 ký tự)
 */
function writeFullExamJson(sheet, rowNum, startCol1Based, jsonStr) {
  const CHUNK_SIZE = 45000;
  let s = String(jsonStr || "");

  if (s.length <= CHUNK_SIZE) {
    sheet.getRange(rowNum, startCol1Based).setValue(s);
    if (sheet.getLastColumn() >= startCol1Based + 1) {
      sheet.getRange(rowNum, startCol1Based + 1).setValue("");
    }
    return;
  }

  // Chuỗi dài hơn 45,000 ký tự -> Chia sang các cột liên tiếp J, K, L, M...
  let currentCol = startCol1Based;
  while (s.length > 0) {
    const chunk = s.substring(0, CHUNK_SIZE);
    sheet.getRange(rowNum, currentCol).setValue(chunk);
    s = s.substring(CHUNK_SIZE);
    currentCol++;
  }

  // Xóa các ô thừa phía sau nếu đề trước đó dài hơn
  const lastCol = sheet.getLastColumn();
  if (currentCol <= lastCol) {
    for (let c = currentCol; c <= lastCol; c++) {
      sheet.getRange(rowNum, c).setValue("");
    }
  }
}

/**
 * ============================================================================
 * BACKEND GOOGLE APPS SCRIPT (GAS) - DÀNH CHO GOOGLE SHEET CÁ NHÂN GIÁO VIÊN
 * ============================================================================
 * Hướng dẫn nhanh:
 * 1. Mở Google Sheets của bạn.
 * 2. Chọn Tiện ích mở rộng (Extensions) -> Apps Script.
 * 3. Dán toàn bộ mã nguồn bên dưới vào file Code.gs.
 * 4. Chạy hàm 'initDatabase()' một lần duy nhất để tự động tạo 4 Sheet và nạp dữ liệu mẫu.
 * 5. Bấm 'Triển khai' (Deploy) -> 'Tùy chọn triển khai mới' (New deployment).
 *    - Loại: 'Ứng dụng web' (Web app).
 *    - Thực thi dưới dạng (Execute as): 'Tôi' (Me).
 *    - Ai có quyền truy cập (Who has access): 'Bất kỳ ai' (Anyone).
 * 6. Sao chép 'URL ứng dụng web' (Web App URL) và dán vào biến API_URL trong file js/auth.js.
 * ============================================================================
 */

// ============================================================================
// CẤU HÌNH LIÊN KẾT BẢNG TÍNH GOOGLE SHEETS
// Dán link Google Sheets của bạn vào đây (nếu để trống, code sẽ tự dùng Sheet đang mở)
const SPREADSHEET_URL = ""; 

// PHIÊN BẢN BACKEND HIỆN TẠI DÀNH CHO GIÁO VIÊN (DẠNG SỐ: 2.1, 2.2, 2.3, 2.4, 3.0, 3.1,...)
const TEACHER_BACKEND_VERSION = "3.1"; 

// ĐỊNH NGHĨA TÊN CÁC SHEET DỮ LIỆU
const SHEETS = {
  HOCSINH: "DATA_HOCSINH",
  GIAOVIEN: "DATA_GIAOVIEN",
  DETHI: "DATA_DETHI",
  KETQUA: "DATA_KETQUA",
  TULUAN: "DATA_TULUAN",
  HUB_SERVERS: "HUB_SERVERS"
};

/**
 * Hàm lấy đối tượng Spreadsheet linh hoạt (hỗ trợ cả URL hoặc Sheet hiện hành)
 */
function getSpreadsheet() {
  if (SPREADSHEET_URL && SPREADSHEET_URL.trim() !== "") {
    return SpreadsheetApp.openByUrl(SPREADSHEET_URL.trim());
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * ============================================================================
 * HÀM CẤP QUYỀN & KIỂM TRA NHANH (CHỌN HÀM NÀY RỒI BẤM 'CHẠY' KHI CẦN CẤP QUYỀN)
 * ============================================================================
 */
function capQuyenVaKiemTra() {
  const ss = getSpreadsheet();
  if (!ss) {
    Logger.log("❌ Không tìm thấy Bảng tính Google Sheets đang mở!");
    return;
  }
  initDatabase();
  Logger.log("✅ Đã cấp quyền và kiểm tra Sheet thành công! Phiên bản Teacher_Code.gs: " + TEACHER_BACKEND_VERSION);
}

/**
 * ============================================================================
 * HÀM CHẠY TRỰC TIẾP: TỰ ĐỘNG THÊM CỘT E (MÔN DẠY) VÀO SHEET DATA_GIAOVIEN
 * Chọn hàm 'chayThemCotMonDayChoGiaoVien' trong menu dropdown rồi bấm 'Chạy' (Run)
 * ============================================================================
 */
function chayThemCotMonDayChoGiaoVien() {
  const ss = getSpreadsheet();
  if (!ss) {
    Logger.log("❌ Không thể kết nối Bảng tính Google Sheets. Vui lòng kiểm tra lại SPREADSHEET_URL!");
    return;
  }
  let sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN || "DATA_GIAOVIEN");
  if (!sheetGV) {
    Logger.log("❌ Không tìm thấy Sheet DATA_GIAOVIEN!");
    return;
  }
  ensureGiaoVienSheetColumns(sheetGV);
  Logger.log("🎉 Hoàn tất quá trình thêm Cột E (Môn dạy) vào Sheet DATA_GIAOVIEN của Giáo viên!");
}

/**
 * Giữ alias tương thích: chayThemCotQuyenChoGiaoVien
 */
function chayThemCotQuyenChoGiaoVien() {
  chayThemCotMonDayChoGiaoVien();
}

/**
 * ============================================================================
 * HÀM CHẠY TRỰC TIẾP: TỰ ĐỘNG THÊM CỘT ĐIỂM TỰ LUẬN & TỔNG ĐIỂM VÀO SHEET DATA_KETQUA
 * Chọn hàm 'chayThemCotTuLuanChoKetQua' trong menu dropdown rồi bấm 'Chạy' (Run)
 * ============================================================================
 */
function chayThemCotTuLuanChoKetQua() {
  const ss = getSpreadsheet();
  if (!ss) {
    Logger.log("❌ Không thể kết nối Bảng tính Google Sheets. Vui lòng kiểm tra lại SPREADSHEET_URL!");
    return;
  }
  let sheetKQ = ss.getSheetByName(SHEETS.KETQUA || "DATA_KETQUA");
  if (!sheetKQ) {
    Logger.log("❌ Không tìm thấy Sheet DATA_KETQUA!");
    return;
  }
  ensureKetQuaSheetColumns(sheetKQ);
  Logger.log("🎉 Hoàn tất quá trình thêm Cột Điểm tự luận và Tổng điểm vào Sheet DATA_KETQUA của Giáo viên!");
}

/**
 * Đảm bảo Sheet DATA_GIAOVIEN có thêm cột D là 'Quyền' và cột E là 'Môn dạy'
 * Cột A: Tài khoản GV | B: Mật khẩu | C: Họ tên GV | D: Quyền | E: Môn dạy | F: Lớp giảng dạy | G: Trường
 */
function ensureGiaoVienSheetColumns(sheetGV) {
  try {
    if (!sheetGV) {
      const ss = getSpreadsheet();
      if (ss) {
        sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN || "DATA_GIAOVIEN");
      }
    }
    if (!sheetGV) return;
    let lastCol = Math.max(sheetGV.getLastColumn(), 5);
    let headerRow = sheetGV.getRange(1, 1, 1, Math.max(lastCol, 12)).getValues()[0];

    // 1. Kiểm tra xem đã có cột Quyền chưa
    let roleColIdx = -1;
    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || "").toLowerCase().trim();
      if (h.includes("quyền") || h.includes("quyen") || h === "role" || h.includes("chức vụ")) {
        roleColIdx = c;
        break;
      }
    }

    if (roleColIdx === -1) {
      sheetGV.insertColumnBefore(4);
      sheetGV.getRange(1, 4).setValue("Quyền");
      formatHeaderRow(sheetGV);
      roleColIdx = 3;

      const allRows = sheetGV.getDataRange().getValues();
      for (let r = 1; r < allRows.length; r++) {
        const roleCell = sheetGV.getRange(r + 1, 4);
        const oldVal = String(roleCell.getValue() || "").trim();
        if (!oldVal) {
          roleCell.setValue("gv");
        }
      }
      Logger.log("✅ Đã thêm cột D (Quyền) vào Sheet DATA_GIAOVIEN!");
    }

    // Đọc lại header sau khi có cột D
    lastCol = Math.max(sheetGV.getLastColumn(), 6);
    headerRow = sheetGV.getRange(1, 1, 1, Math.max(lastCol, 12)).getValues()[0];

    // 2. Kiểm tra xem đã có cột Môn dạy chưa
    let subjectColIdx = -1;
    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || "").toLowerCase().trim();
      if (h.includes("môn") || h.includes("mon") || h.includes("subject") || h.includes("bộ môn")) {
        subjectColIdx = c;
        break;
      }
    }

    if (subjectColIdx === -1) {
      sheetGV.insertColumnBefore(5);
      sheetGV.getRange(1, 5).setValue("Môn dạy");
      formatHeaderRow(sheetGV);
      subjectColIdx = 4;

      const allRows = sheetGV.getDataRange().getValues();
      for (let r = 1; r < allRows.length; r++) {
        const subCell = sheetGV.getRange(r + 1, 5);
        const oldVal = String(subCell.getValue() || "").trim();
        if (!oldVal) {
          subCell.setValue("Tin học");
        }
      }
      Logger.log("✅ Đã chèn thành công Cột E (Môn dạy) vào Sheet DATA_GIAOVIEN!");
    }
  } catch (err) {
    Logger.log("Lỗi ensureGiaoVienSheetColumns trong Teacher_Code: " + err.toString());
  }
}

/**
 * Hàm khởi tạo tự động 5 Sheet chuẩn cấu trúc nếu chưa có và thêm tài khoản mẫu
 * Chạy hàm này 1 lần duy nhất trong trình soạn thảo Apps Script để kiểm tra
 */
function initDatabase() {
  const ss = getSpreadsheet();

  // 1. Cấu trúc Sheet DATA_HOCSINH
  let sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
  if (!sheetHS) {
    sheetHS = ss.insertSheet(SHEETS.HOCSINH);
    const headers = ["Tài khoản HS", "Mật khẩu", "Lớp", "Họ tên", "Ngày sinh", "Giới tính", "Trường"];
    sheetHS.appendRow(headers);
    formatHeaderRow(sheetHS);

    // Thêm dữ liệu học sinh mẫu
    sheetHS.appendRow(["HS001", "123", "9A1", "Nguyễn Văn An", "15/05/2010", "Nam", "THCS Chu Văn An"]);
    sheetHS.appendRow(["HS002", "123", "9A2", "Trần Thị Mai", "20/08/2010", "Nữ", "THCS Chu Văn An"]);
    sheetHS.appendRow(["HS003", "123", "9A1", "Lê Bảo Long", "02/11/2010", "Nam", "THCS Chu Văn An"]);
  }

  // 2. Cấu trúc Sheet DATA_GIAOVIEN (Cột A: Tài khoản GV, B: Mật khẩu, C: Họ tên GV, D: Quyền, E: Môn dạy, F: Lớp giảng dạy, G: Trường)
  let sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);
  if (!sheetGV) {
    sheetGV = ss.insertSheet(SHEETS.GIAOVIEN);
    const headers = ["Tài khoản GV", "Mật khẩu", "Họ tên GV", "Quyền", "Môn dạy", "Lớp giảng dạy", "Trường"];
    sheetGV.appendRow(headers);
    formatHeaderRow(sheetGV);

    // Thêm dữ liệu giáo viên mẫu
    sheetGV.appendRow(["GV001", "123", "Thầy Lê Hoàng Nam", "gv", "Tin học", "9A1, 9A2", "THCS Chu Văn An"]);
    sheetGV.appendRow(["GV002", "123", "Cô Nguyễn Thùy Chi", "gv", "Toán", "9A1, 9A3", "THCS Chu Văn An"]);
  } else {
    ensureGiaoVienSheetColumns(sheetGV);
  }

  // 3. Cấu trúc Sheet DATA_DETHI (Gồm 8 cột: thêm cột Chế độ xem bài)
  let sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    sheetDeThi = ss.insertSheet(SHEETS.DETHI);
    const headers = ["Mã đề thi", "Tên kỳ kiểm tra", "Tài khoản GV tạo", "Lớp được phép thi", "Thời gian làm bài", "Trạng thái (Đóng/Mở)", "Chế độ xem bài", "Chế độ xem điểm", "Số lần cảnh báo", "Dữ liệu đề (JSON)"];
    sheetDeThi.appendRow(headers);
    formatHeaderRow(sheetDeThi);
  } else {
    ensureDeThiSheetColumns(sheetDeThi);
  }

  // 4. Cấu trúc Sheet DATA_KETQUA
  let sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  if (!sheetKetQua) {
    sheetKetQua = ss.insertSheet(SHEETS.KETQUA);
    const headers = [
      "Tài khoản HS", "Lớp", "Họ tên", "Ngày sinh", "Giới tính", "Trường",
      "Thời gian đăng nhập", "Mã đề thi", "Tài khoản GV của đề thi",
      "Điểm tổng", "Điểm tự luận", "Tổng điểm",
      "Số câu đúng/sai", "Thời gian nộp bài", "Chi tiết trả lời"
    ];
    sheetKetQua.appendRow(headers);
    formatHeaderRow(sheetKetQua);
  } else {
    ensureKetQuaSheetColumns(sheetKetQua);
  }

  // 5. Cấu trúc Sheet DATA_TULUAN (Lưu kết quả làm bài tự luận của học sinh để GV chấm thủ công)
  let sheetTuLuan = ss.getSheetByName(SHEETS.TULUAN);
  if (!sheetTuLuan) {
    sheetTuLuan = ss.insertSheet(SHEETS.TULUAN);
    const headers = [
      "Tài khoản HS", "Lớp", "Họ tên", "Ngày sinh", "Giới tính", "Trường",
      "Thời gian đăng nhập", "Mã đề thi", "Tên kỳ kiểm tra", "Thời gian nộp bài",
      "Câu 1 (Tự luận)", "Câu 2 (Tự luận)", "Câu 3 (Tự luận)", "Điểm Tự Luận (GV chấm)", "Nhận xét của GV"
    ];
    sheetTuLuan.appendRow(headers);
    formatHeaderRow(sheetTuLuan, "#059669"); // Màu xanh ngọc chuẩn chuyên nghiệp
  }

  Logger.log("✅ Khởi tạo cơ sở dữ liệu thành công với đầy đủ 5 Sheets dành cho Giáo viên!");
}

/**
 * Đảm bảo Sheet DATA_TULUAN tồn tại và có đủ số lượng cột cho các câu tự luận của đề thi
 */
function ensureTuLuanSheet(ss, essayQuestionCount) {
  let sheetTuLuan = ss.getSheetByName(SHEETS.TULUAN);
  const baseHeaders = [
    "Tài khoản HS", "Lớp", "Họ tên", "Ngày sinh", "Giới tính", "Trường",
    "Thời gian đăng nhập", "Mã đề thi", "Tên kỳ kiểm tra", "Thời gian nộp bài"
  ];
  const count = Math.max(Number(essayQuestionCount) || 1, 1);

  if (!sheetTuLuan) {
    sheetTuLuan = ss.insertSheet(SHEETS.TULUAN);
    const headers = [...baseHeaders];
    for (let i = 1; i <= count; i++) {
      headers.push(`Câu ${i} (Tự luận)`);
    }
    headers.push("Điểm Tự Luận (GV chấm)", "Nhận xét của GV");
    sheetTuLuan.appendRow(headers);
    formatHeaderRow(sheetTuLuan, "#059669");
    return sheetTuLuan;
  }

  // Nếu sheet đã có, kiểm tra xem số cột câu hỏi tự luận đã đủ chưa
  const lastCol = sheetTuLuan.getLastColumn();
  if (lastCol === 0) {
    const headers = [...baseHeaders];
    for (let i = 1; i <= count; i++) {
      headers.push(`Câu ${i} (Tự luận)`);
    }
    headers.push("Điểm Tự Luận (GV chấm)", "Nhận xét của GV");
    sheetTuLuan.appendRow(headers);
    formatHeaderRow(sheetTuLuan, "#059669");
    return sheetTuLuan;
  }

  const existingHeaders = sheetTuLuan.getRange(1, 1, 1, lastCol).getValues()[0];
  // Đếm xem hiện tại có bao nhiêu cột "Câu X (Tự luận)"
  let currentEssayCols = 0;
  for (let c = 0; c < existingHeaders.length; c++) {
    const h = String(existingHeaders[c] || "").toLowerCase();
    if (h.includes("câu") && (h.includes("tự luận") || h.includes("tl"))) {
      currentEssayCols++;
    }
  }

  // Nếu đề thi này có nhiều câu tự luận hơn số cột hiện tại, mở rộng thêm cột
  if (count > currentEssayCols) {
    // Vị trí chèn trước các cột "Điểm Tự Luận", "Nhận xét"
    for (let i = currentEssayCols + 1; i <= count; i++) {
      const colTitle = `Câu ${i} (Tự luận)`;
      sheetTuLuan.insertColumnAfter(sheetTuLuan.getLastColumn() - 2);
      sheetTuLuan.getRange(1, sheetTuLuan.getLastColumn() - 2).setValue(colTitle);
    }
    formatHeaderRow(sheetTuLuan, "#059669");
  }

  return sheetTuLuan;
}

// Định dạng hàng tiêu đề đẹp mắt
function formatHeaderRow(sheet, bgColor) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headerRange = sheet.getRange(1, 1, 1, lastCol);
  headerRange.setBackground(bgColor || "#2563eb");
  headerRange.setFontColor("#ffffff");
  headerRange.setFontWeight("bold");
  sheet.setFrozenRows(1);
}

/**
 * Đảm bảo Sheet DATA_KETQUA có đủ cột "Điểm tự luận" và "Tổng điểm" (nằm cạnh cột J Điểm tổng)
 */
function ensureKetQuaSheetColumns(sheetKetQua) {
  if (!sheetKetQua) return;
  const lastCol = sheetKetQua.getLastColumn();
  if (lastCol === 0) return;

  const headerRow = sheetKetQua.getRange(1, 1, 1, lastCol).getValues()[0];
  let hasDiemTL = false;
  let hasTongDiem = false;
  let colDiemTongIdx = 9; // Mặc định Cột J (index 9, cột 10)

  for (let c = 0; c < headerRow.length; c++) {
    const h = String(headerRow[c] || "").trim().toLowerCase();
    if (h.includes("tự luận") || h.includes("điểm tl")) hasDiemTL = true;
    if (h.includes("tổng điểm") || h.includes("điểm tổng cộng") || h.includes("tn+tl")) hasTongDiem = true;
    if (h === "điểm tổng" || h.includes("điểm trắc nghiệm")) colDiemTongIdx = c;
  }

  // Nếu chưa có cột Điểm tự luận hoặc Tổng điểm, tiến hành chèn 2 cột ngay cạnh cột Điểm tổng (Cột J)
  if (!hasDiemTL || !hasTongDiem) {
    const insertAfterCol = colDiemTongIdx + 1; // 1-based index của cột J
    sheetKetQua.insertColumnsAfter(insertAfterCol, 2);

    // Đặt tên tiêu đề
    sheetKetQua.getRange(1, insertAfterCol + 1).setValue("Điểm tự luận");
    sheetKetQua.getRange(1, insertAfterCol + 2).setValue("Tổng điểm");

    // Định dạng tiêu đề đẹp mắt chuẩn màu của sheet
    const headerRange = sheetKetQua.getRange(1, insertAfterCol + 1, 1, 2);
    headerRange.setBackground("#1e293b");
    headerRange.setFontColor("#ffffff");
    headerRange.setFontWeight("bold");
    headerRange.setHorizontalAlignment("center");

    // Điền dữ liệu mặc định cho các dòng hiện có: Tổng điểm = Điểm TN
    const lastRow = sheetKetQua.getLastRow();
    if (lastRow > 1) {
      const numRows = lastRow - 1;
      const diemTongValues = sheetKetQua.getRange(2, insertAfterCol, numRows, 1).getValues();
      const newTongDiemVals = diemTongValues.map(r => [r[0]]);
      sheetKetQua.getRange(2, insertAfterCol + 2, numRows, 1).setValues(newTongDiemVals);
    }
  }
}

/**
 * Bản đồ ánh xạ chỉ số các cột của Sheet DATA_KETQUA
 */
function getKetQuaColMap(sheetKetQua) {
  ensureKetQuaSheetColumns(sheetKetQua);
  const lastCol = Math.max(sheetKetQua.getLastColumn(), 15);
  const headers = sheetKetQua.getRange(1, 1, 1, lastCol).getValues()[0];

  const colMap = {
    colHS: 0,
    colLop: 1,
    colHoTen: 2,
    colNgaySinh: 3,
    colGioiTinh: 4,
    colTruong: 5,
    colDangNhap: 6,
    colMaDe: 7,
    colGV: 8,
    colDiemTN: 9,       // Cột J: Điểm tổng / Điểm trắc nghiệm
    colDiemTL: 10,      // Cột K: Điểm tự luận
    colTongDiem: 11,    // Cột L: Tổng điểm
    colSoCau: 12,       // Cột M: Số câu đúng/sai
    colThoiGianNop: 13, // Cột N: Thời gian nộp bài
    colChiTiet: 14,     // Cột O: Chi tiết trả lời
    colDiemTLN: -1      // Cột động cuối bảng: Điểm Câu Trả Lời Ngắn (GV chấm thủ công)
  };

  for (let c = 0; c < headers.length; c++) {
    const h = String(headers[c] || "").trim().toLowerCase();
    if (!h) continue;
    if (h.includes("tl ngắn") || h.includes("trả lời ngắn") || h.includes("điểm tln")) colMap.colDiemTLN = c;
    else if (h.includes("tự luận") || h.includes("điểm tl")) colMap.colDiemTL = c;
    else if ((h.includes("tổng") && !h.includes("trắc nghiệm")) || h.includes("tn+tl")) {
      if (c > colMap.colDiemTN) colMap.colTongDiem = c;
    }
    else if (h.includes("số câu") || h.includes("đúng/sai")) colMap.colSoCau = c;
    else if (h.includes("thời gian nộp") || h.includes("giờ nộp")) colMap.colThoiGianNop = c;
    else if (h.includes("chi tiết")) colMap.colChiTiet = c;
    else if (h.includes("tài khoản hs") || h.includes("mã hs")) colMap.colHS = c;
    else if (h.includes("họ tên") || h.includes("họ và tên")) colMap.colHoTen = c;
    else if (h.includes("lớp")) colMap.colLop = c;
    else if (h.includes("mã đề")) colMap.colMaDe = c;
    else if (h.includes("tài khoản gv") || h.includes("mã gv")) colMap.colGV = c;
    else if (h === "điểm tổng" || h.includes("trắc nghiệm")) colMap.colDiemTN = c;
  }

  return colMap;
}

/**
 * Xử lý yêu cầu GET (vừa kiểm tra trạng thái, vừa hỗ trợ fallback truy vấn dữ liệu)
 */
function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action) {
      const payload = e.parameter;
      const action = payload.action;

      switch (action) {
        case "checkBackendVersion":
          return createJsonResponse({
            success: true,
            version: TEACHER_BACKEND_VERSION,
            message: "Phiên bản Teacher_Code.gs: " + TEACHER_BACKEND_VERSION
          });
        case "getStudentsForTeacher":
          return handleGetStudentsForTeacher(payload);
        case "getTeacherExams":
          return handleGetTeacherExams(payload);
        case "getTeacherResults":
          return handleGetTeacherResults(payload);
        case "importEssayScores":
        case "saveEssayScoresBulk":
          return handleImportEssayScores(payload);
        case "importShortAnswerScores":
        case "saveShortAnswerScoresBulk":
          return handleImportShortAnswerScores(payload);
        case "getStudentExams":
          return handleGetStudentExams(payload);
        case "login":
          return handleLogin(payload);
        case "updateStudentPassword":
          return handleUpdateStudentPassword(payload);
        case "batchUpdateStudentPasswords":
          return handleBatchUpdateStudentPasswords(payload);
        case "updateTeacherPassword":
          return handleUpdateTeacherPassword(payload);
        case "deleteStudentResult":
          return handleDeleteStudentResult(payload);
        case "deleteExamResultsBulk":
          return handleDeleteExamResultsBulk(payload);
        case "deleteStudent":
          return handleDeleteStudent(payload);
        case "updateStudent":
        case "editStudent":
          return handleUpdateStudent(payload);
        case "addStudent":
          return handleAddStudent(payload);
        case "transferStudentClass":
          return handleTransferStudentClass(payload);
        case "updateTeacherClasses":
          return handleUpdateTeacherClasses(payload);
        case "ensureDeThiColumns":
          const ssEnsure = getSpreadsheet();
          ensureDeThiSheetColumns(ssEnsure.getSheetByName(SHEETS.DETHI));
          return createJsonResponse({ success: true, message: "Đã nâng cấp Sheet DATA_DETHI đầy đủ cột Chế độ xem bài và Chế độ xem điểm!" });
        case "toggleExamStatus":
          return handleToggleExamStatus(payload);
        case "toggleExamReviewPermission":
          return handleToggleExamReviewPermission(payload);
        case "deleteExam":
          return handleDeleteExam(payload);
        case "getStudentSubmissionDetail":
          return handleGetStudentSubmissionDetail(payload);
        case "verifyAdminPassword":
          return handleVerifyAdminPassword(payload);
      }
    }

    const response = {
      status: "online",
      version: TEACHER_BACKEND_VERSION,
      message: "Google Apps Script API - Hệ Thống Thi Trắc Nghiệm Trực Tuyến đang hoạt động tốt!",
      timestamp: new Date().toISOString()
    };
    return createJsonResponse(response);
  } catch (err) {
    const rawMsg = err.toString();
    let friendlyHint = "";
    if (rawMsg.indexOf("getActiveSpreadsheet") !== -1 || rawMsg.indexOf("không có quyền") !== -1 || rawMsg.indexOf("permission") !== -1) {
      friendlyHint = " | HƯỚNG DẪN SỬA: Trong Apps Script, khi Triển khai (Deploy), mục 'Thực thi dưới dạng' BẮT BUỘC chọn 'Tôi' (Me), mục 'Ai có quyền truy cập' chọn 'Bất kỳ ai' (Anyone), và chạy hàm 'capQuyenVaKiemTra' (hoặc 'initDatabase') 1 lần để cấp quyền.";
    }
    return createJsonResponse({
      success: false,
      message: "Lỗi GET API: " + rawMsg + friendlyHint
    });
  }
}

/**
 * Xử lý yêu cầu POST gửi từ Frontend
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({
        success: false,
        message: "Không tìm thấy dữ liệu gửi lên (Payload trống)!"
      });
    }

    const payload = JSON.parse(e.postData.contents);
    const action = payload.action;

    // Phân luồng hành động theo action
    switch (action) {
      case "login":
        return handleLogin(payload);

      case "verifyAdminPassword":
        return handleVerifyAdminPassword(payload);

      // --- MODULE 2: GIÁO VIÊN ---
      case "saveExam":
        return handleSaveExam(payload);

      case "getTeacherExams":
        return handleGetTeacherExams(payload);

      case "toggleExamStatus":
        return handleToggleExamStatus(payload);

      case "toggleExamReviewPermission":
        return handleToggleExamReviewPermission(payload);

      case "deleteExam":
        return handleDeleteExam(payload);

      case "getStudentSubmissionDetail":
        return handleGetStudentSubmissionDetail(payload);

      case "getTeacherResults":
        return handleGetTeacherResults(payload);

      case "importEssayScores":
      case "saveEssayScoresBulk":
        return handleImportEssayScores(payload);

      case "importShortAnswerScores":
      case "saveShortAnswerScoresBulk":
        return handleImportShortAnswerScores(payload);

      case "getStudentsForTeacher":
        return handleGetStudentsForTeacher(payload);

      case "updateStudentPassword":
        return handleUpdateStudentPassword(payload);

      case "batchUpdateStudentPasswords":
        return handleBatchUpdateStudentPasswords(payload);

      case "updateTeacherPassword":
        return handleUpdateTeacherPassword(payload);

      case "deleteStudentResult":
        return handleDeleteStudentResult(payload);

      case "deleteExamResultsBulk":
        return handleDeleteExamResultsBulk(payload);

      case "deleteStudent":
        return handleDeleteStudent(payload);

      case "updateStudent":
      case "editStudent":
        return handleUpdateStudent(payload);

      case "addStudent":
        return handleAddStudent(payload);

      case "transferStudentClass":
        return handleTransferStudentClass(payload);

      case "updateTeacherClasses":
        return handleUpdateTeacherClasses(payload);

      case "ensureDeThiColumns":
        const ssEnsurePost = getSpreadsheet();
        ensureDeThiSheetColumns(ssEnsurePost.getSheetByName(SHEETS.DETHI));
        return createJsonResponse({ success: true, message: "Đã nâng cấp Sheet DATA_DETHI đầy đủ cột Chế độ xem bài và Chế độ xem điểm!" });

      // --- MODULE 3: HỌC SINH ---
      case "getStudentExams":
        return handleGetStudentExams(payload);

      case "submitExam":
        return handleSubmitExam(payload);

      default:
        return createJsonResponse({
          success: false,
          message: "Hành động (action) không hợp lệ hoặc chưa được hỗ trợ: " + action
        });
    }

  } catch (error) {
    const rawMsg = error.toString();
    let friendlyHint = "";
    if (rawMsg.indexOf("getActiveSpreadsheet") !== -1 || rawMsg.indexOf("không có quyền") !== -1 || rawMsg.indexOf("permission") !== -1) {
      friendlyHint = " | HƯỚNG DẪN SỬA: Trong Apps Script, mục 'Thực thi dưới dạng' BẮT BUỘC chọn 'Tôi' (Me), mục 'Ai có quyền truy cập' chọn 'Bất kỳ ai' (Anyone), và chạy hàm 'capQuyenVaKiemTra' (hoặc 'initDatabase') 1 lần để cấp quyền.";
    }
    return createJsonResponse({
      success: false,
      message: "Lỗi xử lý máy chủ: " + rawMsg + friendlyHint
    });
  }
}

/**
 * XỬ LÝ ĐĂNG NHẬP (HỖ TRỢ ĐỊNH TUYẾN TRẠM TRUNG TÂM TỰ ĐỘNG)
 * Payload: { action: "login", username: "...", password: "...", role: "GV" | "HS" }
 */
function handleLogin(payload) {
  const ss = getSpreadsheet();
  const role = (payload.role || "HS").toUpperCase();
  const username = String(payload.username || "").trim();
  const password = String(payload.password || "").trim();

  if (!username || !password) {
    return createJsonResponse({
      success: false,
      message: "Vui lòng nhập đầy đủ tài khoản và mật khẩu!"
    });
  }

  if (role === "GV") {
    // 1. ĐĂNG NHẬP CHO GIÁO VIÊN
    const sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);
    if (!sheetGV) {
      return createJsonResponse({
        success: false,
        message: "Chưa cấu hình Sheet DATA_GIAOVIEN. Hãy chạy hàm initDatabase() trước!"
      });
    }

    const gvCols = getGiaoVienColMap(sheetGV);
    const data = sheetGV.getDataRange().getValues();
    let userFound = false;

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[gvCols.colUser] && !row[gvCols.colPass]) continue; // Bỏ qua dòng trống

      const gvUser = String(row[gvCols.colUser] !== null && row[gvCols.colUser] !== undefined ? row[gvCols.colUser] : "").trim().replace(/\u00A0/g, "");
      const gvPass = String(row[gvCols.colPass] !== null && row[gvCols.colPass] !== undefined ? row[gvCols.colPass] : "").trim().replace(/\u00A0/g, "");

      if (gvUser.toLowerCase() === username.toLowerCase()) {
        userFound = true;
        if (gvPass === password) {
          let personalServerUrl = "";
          try {
            if (typeof ScriptApp !== "undefined" && ScriptApp.getService) {
              personalServerUrl = ScriptApp.getService().getUrl() || "";
            }
          } catch (eUrl) {}

          return createJsonResponse({
            success: true,
            message: "Đăng nhập Giáo viên thành công!",
            role: "GV",
            data: {
              username: gvUser,
              hoTenGV: String(row[gvCols.colName] || ""),
              monDay: (gvCols.colSubject >= 0 ? String(row[gvCols.colSubject] || "").trim() : "") || "Tin học",
              lopGiangDay: String(row[gvCols.colClass] || ""),
              truong: String(row[gvCols.colSchool] || ""),
              ngaySinh: row[5] ? formatBirthDateValue(row[5]) : "",
              serverUrl: personalServerUrl || ""
            }
          });
        } else {
          return createJsonResponse({
            success: false,
            message: "Mật khẩu không chính xác! Vui lòng kiểm tra lại."
          });
        }
      }
    }

    return createJsonResponse({
      success: false,
      message: userFound 
        ? "Mật khẩu không chính xác!" 
        : `Tài khoản Giáo viên "${username}" không tồn tại trên Google Sheets!`
    });

  } else {
    // 2. ĐĂNG NHẬP CHO HỌC SINH
    const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
    if (!sheetHS) {
      return createJsonResponse({
        success: false,
        message: "Chưa cấu hình Sheet DATA_HOCSINH. Hãy chạy hàm initDatabase() trước!"
      });
    }

    const data = sheetHS.getDataRange().getValues();
    const hsCols = getHocSinhColMap(sheetHS);
    let userFound = false;

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[hsCols.colUser] && !row[hsCols.colPass]) continue; // Bỏ qua dòng trống

      const hsUser = String(row[hsCols.colUser] !== null && row[hsCols.colUser] !== undefined ? row[hsCols.colUser] : "").trim().replace(/\u00A0/g, "");
      const hsPass = String(row[hsCols.colPass] !== null && row[hsCols.colPass] !== undefined ? row[hsCols.colPass] : "").trim().replace(/\u00A0/g, "");

      if (hsUser.toLowerCase() === username.toLowerCase()) {
        userFound = true;
        if (hsPass === password) {
          return createJsonResponse({
            success: true,
            message: "Đăng nhập Học sinh thành công!",
            role: "HS",
            data: {
              username: hsUser,
              lop: formatClassValue(row[hsCols.colClass]),
              hoTen: String(row[hsCols.colName] || ""),
              ngaySinh: formatBirthDateValue(row[hsCols.colDob]),
              gioiTinh: String(row[hsCols.colGender] || ""),
              truong: String(row[hsCols.colSchool] || "")
            }
          });
        } else {
          return createJsonResponse({
            success: false,
            message: "Mật khẩu không chính xác! Vui lòng kiểm tra lại."
          });
        }
      }
    }

    return createJsonResponse({
      success: false,
      message: userFound 
        ? "Mật khẩu không chính xác!" 
        : `Tài khoản Học sinh "${username}" không tồn tại trên hệ thống hoặc chưa được đồng bộ lên Trạm Trung Tâm!`
    });
  }
}

/**
 * XÁC THỰC MẬT KHẨU BẢO MẬT CẤU HÌNH BACKEND (ĐỌC LINH HOẠT TẠI Ô F2, G1 HOẶC CẠNH CHỮ CẤU HÌNH BACKEND)
 * Payload: { action: "verifyAdminPassword", password: "..." }
 */
function handleVerifyAdminPassword(payload) {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(SHEETS.GIAOVIEN || "DATA_GIAOVIEN");
    if (!sheet) {
      return createJsonResponse({
        success: false,
        message: "Không tìm thấy sheet DATA_GIAOVIEN trên Google Sheets chính!"
      });
    }

    const inputPass = payload && payload.password !== undefined ? String(payload.password).trim() : "";
    if (!inputPass) {
      return createJsonResponse({
        success: false,
        message: "Vui lòng nhập mật khẩu!"
      });
    }

    // Đọc danh sách các ô tiềm năng (F2 nơi người dùng đặt 1234, G1, G2, F1)
    const candidates = [];
    
    // 1. Ô F2 (vị trí người dùng đang đặt 1234 cạnh chữ CẤU HÌNH BACKEND)
    try { candidates.push(String(sheet.getRange("F2").getValue() || "").trim()); } catch(e) {}
    // 2. Ô G1
    try { candidates.push(String(sheet.getRange("G1").getValue() || "").trim()); } catch(e) {}
    // 3. Ô G2
    try { candidates.push(String(sheet.getRange("G2").getValue() || "").trim()); } catch(e) {}
    // 4. Ô F1
    try { candidates.push(String(sheet.getRange("F1").getValue() || "").trim()); } catch(e) {}

    // 5. Quét tìm ô bên cạnh nhãn "CẤU HÌNH BACKEND"
    try {
      const topData = sheet.getRange(1, 1, Math.min(sheet.getLastRow(), 10), Math.min(sheet.getLastColumn(), 10)).getValues();
      for (let r = 0; r < topData.length; r++) {
        for (let c = 0; c < topData[r].length; c++) {
          const cellStr = String(topData[r][c] || "").toUpperCase();
          if (cellStr.includes("CẤU HÌNH") || cellStr.includes("BACKEND")) {
            if (c > 0) candidates.push(String(topData[r][c - 1] || "").trim());
            if (c + 1 < topData[r].length) candidates.push(String(topData[r][c + 1] || "").trim());
          }
        }
      }
    } catch(e) {}

    // Lọc các giá trị hợp lệ
    const validPasswords = candidates.filter(p => p && !p.toUpperCase().includes("CẤU HÌNH") && !p.toUpperCase().includes("BACKEND"));

    if (validPasswords.length === 0) {
      return createJsonResponse({
        success: false,
        message: "Chưa cấu hình mật khẩu quản trị tại ô F2 hoặc G1 của sheet DATA_GIAOVIEN!"
      });
    }

    if (validPasswords.includes(inputPass)) {
      return createJsonResponse({
        success: true,
        message: "Xác thực mật khẩu quản trị thành công!"
      });
    } else {
      return createJsonResponse({
        success: false,
        message: "Mật khẩu quản trị không chính xác! Vui lòng kiểm tra lại ô F2 hoặc G1 trong sheet DATA_GIAOVIEN."
      });
    }
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi xác thực mật khẩu: " + err.toString()
    });
  }
}

// ============================================================================
// MODULE 2: XỬ LÝ DÀNH CHO GIÁO VIÊN
// ============================================================================

/**
 * Tự động kiểm tra và nâng cấp Sheet DATA_DETHI để luôn có cột 'Chế độ xem bài'
 */
/**
 * Tự động kiểm tra và nâng cấp Sheet DATA_DETHI để luôn có 2 cột:
 * Cột 'Chế độ xem bài' và cột 'Chế độ xem điểm'
 */
function ensureDeThiSheetColumns(sheetDeThi) {
  try {
    const data = sheetDeThi.getDataRange().getValues();
    if (!data || data.length === 0) return;
    let headerRow = data[0];

    // 1. Kiểm tra xem đã có cột Chế độ xem bài chưa
    let reviewColIdx = -1;
    let scoreColIdx = -1;
    let violationColIdx = -1;
    let jsonColIdx = -1;

    for (let c = 0; c < headerRow.length; c++) {
      const hText = String(headerRow[c] || "").toLowerCase().trim();
      if (hText.indexOf("xem lại") !== -1 || (hText.indexOf("chế độ xem") !== -1 && hText.indexOf("điểm") === -1)) {
        reviewColIdx = c;
      }
      if (hText.indexOf("xem điểm") !== -1 || (hText.indexOf("chế độ") !== -1 && hText.indexOf("điểm") !== -1)) {
        scoreColIdx = c;
      }
      if (hText.indexOf("cảnh báo") !== -1 || hText.indexOf("vi phạm") !== -1) {
        violationColIdx = c;
      }
      if (hText.indexOf("json") !== -1 || hText.indexOf("dữ liệu") !== -1) {
        jsonColIdx = c;
      }
    }

    // Nếu chưa có cột "Chế độ xem bài"
    if (reviewColIdx === -1) {
      const insertAt = jsonColIdx !== -1 ? jsonColIdx + 1 : 7;
      sheetDeThi.insertColumnBefore(insertAt);
      sheetDeThi.getRange(1, insertAt).setValue("Chế độ xem bài");
      reviewColIdx = insertAt - 1;
      formatHeaderRow(sheetDeThi);
    }

    // Lấy lại header sau khi có thể đã chèn cột xem bài
    let refreshedData = sheetDeThi.getDataRange().getValues();
    headerRow = refreshedData[0];
    scoreColIdx = -1;
    violationColIdx = -1;
    jsonColIdx = -1;
    for (let c = 0; c < headerRow.length; c++) {
      const hText = String(headerRow[c] || "").toLowerCase().trim();
      if (hText.indexOf("xem điểm") !== -1 || (hText.indexOf("chế độ") !== -1 && hText.indexOf("điểm") !== -1)) {
        scoreColIdx = c;
      }
      if (hText.indexOf("cảnh báo") !== -1 || hText.indexOf("vi phạm") !== -1) {
        violationColIdx = c;
      }
      if (hText.indexOf("json") !== -1 || hText.indexOf("dữ liệu") !== -1) {
        jsonColIdx = c;
      }
    }

    // 2. Kiểm tra xem đã có cột "Chế độ xem điểm" chưa
    if (scoreColIdx === -1) {
      const insertScoreAt = jsonColIdx !== -1 ? jsonColIdx + 1 : (headerRow.length >= 8 ? 8 : headerRow.length + 1);
      sheetDeThi.insertColumnBefore(insertScoreAt);
      sheetDeThi.getRange(1, insertScoreAt).setValue("Chế độ xem điểm");
      scoreColIdx = insertScoreAt - 1;
      formatHeaderRow(sheetDeThi);

      // Tự động quét và cập nhật giá trị cho các đề thi cũ
      const latestData = sheetDeThi.getDataRange().getValues();
      const currentJsonIdx = latestData[0].findIndex(h => String(h).toLowerCase().includes("json") || String(h).toLowerCase().includes("dữ liệu"));
      const targetJsonCol = currentJsonIdx !== -1 ? currentJsonIdx : (latestData[0].length - 1);

      for (let i = 1; i < latestData.length; i++) {
        const jsonStr = String(latestData[i][targetJsonCol] || "");
        let isAllowScore = true;
        try {
          const parsed = JSON.parse(jsonStr);
          isAllowScore = (parsed.choXemDiem !== false);
        } catch (e) {
          isAllowScore = true;
        }
        sheetDeThi.getRange(i + 1, scoreColIdx + 1).setValue(isAllowScore ? "Cho xem điểm" : "Khóa xem điểm");
      }
    }

    // Lấy lại header sau khi có thể đã chèn cột xem điểm
    refreshedData = sheetDeThi.getDataRange().getValues();
    headerRow = refreshedData[0];
    violationColIdx = -1;
    jsonColIdx = -1;
    for (let c = 0; c < headerRow.length; c++) {
      const hText = String(headerRow[c] || "").toLowerCase().trim();
      if (hText.indexOf("cảnh báo") !== -1 || hText.indexOf("vi phạm") !== -1) {
        violationColIdx = c;
      }
      if (hText.indexOf("json") !== -1 || hText.indexOf("dữ liệu") !== -1) {
        jsonColIdx = c;
      }
    }

    // 3. Kiểm tra xem đã có cột "Số lần cảnh báo" chưa
    if (violationColIdx === -1) {
      const insertViolationsAt = jsonColIdx !== -1 ? jsonColIdx + 1 : (headerRow.length >= 9 ? 9 : headerRow.length + 1);
      sheetDeThi.insertColumnBefore(insertViolationsAt);
      sheetDeThi.getRange(1, insertViolationsAt).setValue("Số lần cảnh báo");
      violationColIdx = insertViolationsAt - 1;
      formatHeaderRow(sheetDeThi);

      // Tự động quét và cập nhật giá trị cho các đề thi cũ
      const latestData = sheetDeThi.getDataRange().getValues();
      const currentJsonIdx = latestData[0].findIndex(h => String(h).toLowerCase().includes("json") || String(h).toLowerCase().includes("dữ liệu"));
      const targetJsonCol = currentJsonIdx !== -1 ? currentJsonIdx : (latestData[0].length - 1);

      for (let i = 1; i < latestData.length; i++) {
        const jsonStr = String(latestData[i][targetJsonCol] || "");
        let vText = "Không giới hạn";
        try {
          const parsed = JSON.parse(jsonStr);
          if (parsed.choXemLaiBai === false) {
            const vLimit = Number(parsed.soLanViPhamChoPhep) || 5;
            vText = vLimit + " lần";
          }
        } catch (e) {}
        sheetDeThi.getRange(i + 1, violationColIdx + 1).setValue(vText);
      }
    }
  } catch (err) {
    Logger.log("Lỗi kiểm tra cột DATA_DETHI: " + err.toString());
  }
}

/**
 * Trợ giúp xác định chính xác index các cột của DATA_DETHI linh hoạt
 */
function getDeThiColumnIndexes(sheetDeThi) {
  const headerRow = sheetDeThi.getRange(1, 1, 1, Math.max(sheetDeThi.getLastColumn(), 1)).getValues()[0];
  let reviewCol = -1;
  let scoreCol = -1;
  let violationCol = -1;
  let jsonCol = -1;

  for (let c = 0; c < headerRow.length; c++) {
    const h = String(headerRow[c] || "").toLowerCase().trim();
    if (h.indexOf("xem lại") !== -1 || (h.indexOf("chế độ xem") !== -1 && h.indexOf("điểm") === -1)) {
      reviewCol = c;
    }
    if (h.indexOf("xem điểm") !== -1 || (h.indexOf("chế độ") !== -1 && h.indexOf("điểm") !== -1)) {
      scoreCol = c;
    }
    if (h.indexOf("cảnh báo") !== -1 || h.indexOf("vi phạm") !== -1) {
      violationCol = c;
    }
    if (h.indexOf("json") !== -1 || h.indexOf("dữ liệu") !== -1) {
      jsonCol = c;
    }
  }

  if (jsonCol === -1) jsonCol = headerRow.length - 1;
  if (reviewCol === -1) reviewCol = 6;
  if (scoreCol === -1) scoreCol = 7;
  if (violationCol === -1) violationCol = (jsonCol > 8) ? 8 : -1;

  return { reviewCol, scoreCol, violationCol, jsonCol };
}

function isSameTeacherAccount(acc1, acc2) {
  var s1 = String(acc1 || "").trim().toLowerCase();
  var s2 = String(acc2 || "").trim().toLowerCase();
  if (s1 === s2) return true;
  if (s1.startsWith("'")) s1 = s1.substring(1).trim();
  if (s2.startsWith("'")) s2 = s2.substring(1).trim();
  if (s1 === s2) return true;
  var clean1 = s1.replace(/^0+/, "");
  var clean2 = s2.replace(/^0+/, "");
  if (clean1 && clean2 && clean1 === clean2) return true;
  return false;
}

function isSameStudentAccount(acc1, acc2) {
  if (!acc1 || !acc2) return false;
  var s1 = String(acc1 || "").trim().toLowerCase();
  var s2 = String(acc2 || "").trim().toLowerCase();
  if (s1 === s2) return true;
  if (s1.startsWith("'")) s1 = s1.substring(1).trim();
  if (s2.startsWith("'")) s2 = s2.substring(1).trim();
  if (s1 === s2) return true;
  var clean1 = s1.replace(/^0+/, "");
  var clean2 = s2.replace(/^0+/, "");
  if (clean1 && clean2 && clean1 === clean2) return true;
  return false;
}

function handleSaveExam(payload) {
  const ss = getSpreadsheet();
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    return createJsonResponse({ success: false, message: "Không tìm thấy sheet DATA_DETHI!" });
  }

  ensureDeThiSheetColumns(sheetDeThi);
  const cols = getDeThiColumnIndexes(sheetDeThi);

  const usernameGV = String(payload.usernameGV || "").trim();
  const tenKyThi = String(payload.tenKyThi || "").trim();
  const lopChoPhep = String(payload.lopChoPhep || "").trim();
  const thoiGian = Number(payload.thoiGian) || 45;
  const trangThai = String(payload.trangThai || "Mở").trim();
  const choXemLaiBai = (payload.choXemLaiBai !== false);
  const choXemDiem = (payload.choXemDiem !== false);
  const cheDoThi = payload.cheDoThi || payload.duLieuDe?.cheDoThi || (choXemLaiBai === false ? "chinh_thuc" : "on_tap");
  const cauHinhDiemDungSai = (payload.cauHinhDiemDungSai === "chia_deu" || payload.duLieuDe?.cauHinhDiemDungSai === "chia_deu") ? "chia_deu" : "bo_gddt";

  let cheDoXemText = "";
  if (cheDoThi === "chinh_thuc") {
    cheDoXemText = choXemLaiBai ? "Thi chính thức (Cho xem sau thi)" : "Thi chính thức (Khóa xem bài)";
  } else {
    cheDoXemText = choXemLaiBai ? "Ôn tập (Cho xem lại bài)" : "Ôn tập (Khóa xem lại bài)";
  }
  const cheDoXemDiemText = choXemDiem ? "Cho xem điểm" : "Khóa xem điểm";

  let duLieuDeObj = payload.duLieuDe || {};
  if (typeof duLieuDeObj === "string") {
    try { duLieuDeObj = JSON.parse(duLieuDeObj); } catch (e) { duLieuDeObj = {}; }
  }
  duLieuDeObj.cheDoThi = cheDoThi;
  duLieuDeObj.choXemLaiBai = choXemLaiBai;
  duLieuDeObj.choXemDiem = choXemDiem;
  duLieuDeObj.cauHinhDiemDungSai = cauHinhDiemDungSai;
  duLieuDeObj.soLanViPhamChoPhep = (cheDoThi === "chinh_thuc") ? (Number(payload.soLanViPhamChoPhep) > 0 ? Number(payload.soLanViPhamChoPhep) : 5) : 0;
  if (payload.hoTenGV) {
    duLieuDeObj.hoTenGV = String(payload.hoTenGV).trim();
  }
  const duLieuDeStr = JSON.stringify(duLieuDeObj);

  const canhBaoViPhamText = (cheDoThi === "chinh_thuc") ? ((Number(payload.soLanViPhamChoPhep) > 0 ? Number(payload.soLanViPhamChoPhep) : 5) + " lần") : "Không giới hạn";

  let maDe = String(payload.maDe || "").trim();

  if (!tenKyThi) {
    return createJsonResponse({ success: false, message: "Tên kỳ kiểm tra không được để trống!" });
  }

  const data = sheetDeThi.getDataRange().getValues();
  let updated = false;

  // 1. Nếu đã có mã đề, tìm dòng để cập nhật
  if (maDe) {
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === maDe) {
        const rowNum = i + 1;
        sheetDeThi.getRange(rowNum, 2).setValue(tenKyThi);
        if (usernameGV) {
          const gvCell = sheetDeThi.getRange(rowNum, 3);
          gvCell.setNumberFormat("@");
          gvCell.setValue(usernameGV);
        }
        sheetDeThi.getRange(rowNum, 4).setValue(lopChoPhep);
        sheetDeThi.getRange(rowNum, 5).setValue(thoiGian);
        sheetDeThi.getRange(rowNum, 6).setValue(trangThai);
        sheetDeThi.getRange(rowNum, cols.reviewCol + 1).setValue(cheDoXemText);
        sheetDeThi.getRange(rowNum, cols.scoreCol + 1).setValue(cheDoXemDiemText);
        if (cols.violationCol !== -1) {
          sheetDeThi.getRange(rowNum, cols.violationCol + 1).setValue(canhBaoViPhamText);
        }
        try {
          writeFullExamJson(sheetDeThi, rowNum, cols.jsonCol + 1, duLieuDeStr);
        } catch (setErr) {
          return createJsonResponse({
            success: false,
            message: "Lỗi ghi dữ liệu đề thi vào Google Sheets: " + setErr.message
          });
        }
        updated = true;
        break;
      }
    }
  }

  // 2. Nếu chưa có mã đề (hoặc mã đề không khớp), tự động kiểm tra xem giáo viên này đã có đề trùng tên kiểm tra chưa để cập nhật đè, tránh tạo thêm đề mới trùng lặp
  if (!updated && tenKyThi) {
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]).trim().toLowerCase() === tenKyThi.toLowerCase()) {
        const rowNum = i + 1;
        maDe = String(data[i][0]).trim(); // Giữ nguyên mã đề cũ đã có
        sheetDeThi.getRange(rowNum, 2).setValue(tenKyThi);
        if (usernameGV) {
          const gvCell = sheetDeThi.getRange(rowNum, 3);
          gvCell.setNumberFormat("@");
          gvCell.setValue(usernameGV);
        }
        sheetDeThi.getRange(rowNum, 4).setValue(lopChoPhep);
        sheetDeThi.getRange(rowNum, 5).setValue(thoiGian);
        sheetDeThi.getRange(rowNum, 6).setValue(trangThai);
        sheetDeThi.getRange(rowNum, cols.reviewCol + 1).setValue(cheDoXemText);
        sheetDeThi.getRange(rowNum, cols.scoreCol + 1).setValue(cheDoXemDiemText);
        if (cols.violationCol !== -1) {
          sheetDeThi.getRange(rowNum, cols.violationCol + 1).setValue(canhBaoViPhamText);
        }
        try {
          writeFullExamJson(sheetDeThi, rowNum, cols.jsonCol + 1, duLieuDeStr);
        } catch (setErr) {
          return createJsonResponse({
            success: false,
            message: "Lỗi ghi dữ liệu đề thi vào Google Sheets: " + setErr.message
          });
        }
        updated = true;
        break;
      }
    }
  }

  // 3. Nếu thực sự là đề mới hoàn toàn
  if (!updated) {
    maDe = "DE_" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmmss") + "_" + Math.floor(Math.random() * 1000);
    let newRow = [];
    if (cols.violationCol !== -1) {
      newRow = [maDe, tenKyThi, usernameGV, lopChoPhep, thoiGian, trangThai, cheDoXemText, cheDoXemDiemText, canhBaoViPhamText, ""];
    } else {
      newRow = [maDe, tenKyThi, usernameGV, lopChoPhep, thoiGian, trangThai, cheDoXemText, cheDoXemDiemText, ""];
    }
    try {
      sheetDeThi.appendRow(newRow);
      const newRowNum = sheetDeThi.getLastRow();
      if (usernameGV) {
        const gvCell = sheetDeThi.getRange(newRowNum, 3);
        gvCell.setNumberFormat("@");
        gvCell.setValue(usernameGV);
      }
      writeFullExamJson(sheetDeThi, newRowNum, cols.jsonCol + 1, duLieuDeStr);
    } catch (appErr) {
      return createJsonResponse({
        success: false,
        message: "Lỗi thêm đề mới vào Google Sheets: " + appErr.message
      });
    }
  }

  return createJsonResponse({
    success: true,
    message: updated ? "Cập nhật đề thi thành công!" : "Tạo đề thi mới thành công!",
    maDe: maDe,
    choXemLaiBai: choXemLaiBai,
    choXemDiem: choXemDiem
  });
}

function handleGetTeacherExams(payload) {
  const ss = getSpreadsheet();
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    return createJsonResponse({ success: true, exams: [] });
  }

  ensureDeThiSheetColumns(sheetDeThi);
  const cols = getDeThiColumnIndexes(sheetDeThi);

  const usernameGV = String(payload.usernameGV || "").trim().toLowerCase();
  const data = sheetDeThi.getDataRange().getValues();
  const exams = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue;
    // Trên Sheet cá nhân của Giáo viên, toàn bộ đề thi trong DATA_DETHI đều hiển thị cho Giáo viên này
    // (Bao gồm đề tự tạo và đề được chia sẻ từ Admin hoặc đồng nghiệp gửi qua)
    {
      const cheDoXemText = String(row[cols.reviewCol] || "").trim();
      const cheDoXemDiemText = String(row[cols.scoreCol] || "").trim();
      const jsonRaw = readFullExamJson(row, cols.jsonCol);

      let duLieuDeParsed = {};
      try {
        duLieuDeParsed = typeof jsonRaw === "string" ? JSON.parse(jsonRaw) : (jsonRaw || {});
      } catch (e) {
        duLieuDeParsed = {};
      }

      let choXemLaiBai = true;
      if (cheDoXemText) {
        choXemLaiBai = cheDoXemText.indexOf("Khóa") === -1;
      } else {
        choXemLaiBai = (duLieuDeParsed.choXemLaiBai !== false);
      }

      let choXemDiem = true;
      if (cheDoXemDiemText) {
        choXemDiem = cheDoXemDiemText.indexOf("Khóa") === -1;
      } else {
        choXemDiem = (duLieuDeParsed.choXemDiem !== false);
      }

      const essayList = (duLieuDeParsed.tuLuan && Array.isArray(duLieuDeParsed.tuLuan.danhSachCauHoi)) ? duLieuDeParsed.tuLuan.danhSachCauHoi : [];
      const soCauTuLuan = essayList.length > 0 ? essayList.length : (duLieuDeParsed.tuLuan && duLieuDeParsed.tuLuan.noiDung ? 1 : 0);
      const hasTuLuan = !!(duLieuDeParsed.tuLuan && (duLieuDeParsed.tuLuan.noiDung || duLieuDeParsed.tuLuan.linkForm || essayList.length > 0));

      let cheDoThi = "on_tap";
      if (duLieuDeParsed.cheDoThi) {
        cheDoThi = duLieuDeParsed.cheDoThi;
      } else if (cheDoXemText && (cheDoXemText.indexOf("Thi") !== -1 || cheDoXemText.indexOf("chính thức") !== -1)) {
        cheDoThi = "chinh_thuc";
      } else if (choXemLaiBai === false) {
        cheDoThi = "chinh_thuc";
      }

      exams.push({
        maDe: String(row[0]),
        tenKyThi: String(row[1]),
        usernameGV: String(row[2]),
        lopChoPhep: String(row[3]),
        thoiGian: Number(row[4]) || 45,
        trangThai: String(row[5] || "Mở"),
        cheDoThi: cheDoThi,
        choXemLaiBai: choXemLaiBai,
        choXemDiem: choXemDiem,
        cauHinhDiemDungSai: duLieuDeParsed.cauHinhDiemDungSai || "bo_gddt",
        soLanViPhamChoPhep: (cheDoThi === "chinh_thuc" ? (Number(duLieuDeParsed.soLanViPhamChoPhep) || 5) : 0),
        soCauHoi: (duLieuDeParsed.cauHoi || []).length,
        soCauTuLuan: soCauTuLuan,
        hasTuLuan: hasTuLuan,
        duLieuDe: duLieuDeParsed
      });
    }
  }

  return createJsonResponse({
    success: true,
    version: TEACHER_BACKEND_VERSION,
    exams: exams
  });
}

function handleToggleExamStatus(payload) {
  const ss = getSpreadsheet();
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    return createJsonResponse({ success: false, message: "Không tìm thấy sheet DATA_DETHI!" });
  }

  const maDe = String(payload.maDe || "").trim();
  const newStatus = String(payload.trangThai || "Mở").trim();
  const usernameGV = String(payload.usernameGV || "").trim();

  const data = sheetDeThi.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === maDe) {
      // Trên Sheet cá nhân của Giáo viên, toàn bộ đề thi đều thuộc quyền quản lý của Giáo viên
      sheetDeThi.getRange(i + 1, 6).setValue(newStatus);
      if (usernameGV && !data[i][2]) {
        sheetDeThi.getRange(i + 1, 3).setValue(usernameGV);
      }
      return createJsonResponse({
        success: true,
        message: `Đã đổi trạng thái đề thi sang: "${newStatus}"`,
        trangThai: newStatus,
        maDe: maDe
      });
    }
  }

  return createJsonResponse({ success: false, message: "Không tìm thấy đề thi với mã: " + maDe });
}

/**
 * Xóa đề thi
 */
function handleDeleteExam(payload) {
  const ss = getSpreadsheet();
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    return createJsonResponse({ success: false, message: "Không tìm thấy sheet DATA_DETHI!" });
  }

  const maDe = String(payload.maDe || "").trim();

  const data = sheetDeThi.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === maDe) {
      // Trên Sheet cá nhân của Giáo viên, Giáo viên có toàn quyền xóa đề thi trên Sheet của mình
      sheetDeThi.deleteRow(i + 1);
      return createJsonResponse({ success: true, message: "Đã xóa đề thi thành công!", maDe: maDe });
    }
  }

  return createJsonResponse({ success: false, message: "Không tìm thấy đề thi cần xóa!" });
}

/**
 * Cập nhật nhanh quyền xem lại bài thi & đáp án của học sinh
 */
function handleToggleExamReviewPermission(payload) {
  const ss = getSpreadsheet();
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    return createJsonResponse({ success: false, message: "Không tìm thấy sheet DATA_DETHI!" });
  }

  ensureDeThiSheetColumns(sheetDeThi);
  const cols = getDeThiColumnIndexes(sheetDeThi);

  const maDe = String(payload.maDe || "").trim();
  const choXemLaiBai = (payload.choXemLaiBai === true || payload.choXemLaiBai === "true" || payload.choXemLaiBai === 1 || payload.choXemLaiBai === "1");

  if (!maDe) {
    return createJsonResponse({ success: false, message: "Mã đề thi không được để trống!" });
  }

  const data = sheetDeThi.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === maDe) {
      const rowNum = i + 1;
      let jsonRaw = readFullExamJson(data[i], cols.jsonCol);
      let duLieuDeObj = {};
      try {
        duLieuDeObj = typeof jsonRaw === "string" ? JSON.parse(jsonRaw) : (jsonRaw || {});
      } catch (e) {
        duLieuDeObj = {};
      }

      duLieuDeObj.choXemLaiBai = choXemLaiBai;
      const currentReviewColText = String(data[i][cols.reviewCol] || "");
      const cheDoThi = duLieuDeObj.cheDoThi || ((currentReviewColText.includes("Thi") || currentReviewColText.includes("chính thức")) ? "chinh_thuc" : "on_tap");
      duLieuDeObj.cheDoThi = cheDoThi;

      let cheDoXemText = "";
      if (cheDoThi === "chinh_thuc") {
        cheDoXemText = choXemLaiBai ? "Thi chính thức (Cho xem sau thi)" : "Thi chính thức (Khóa xem bài)";
      } else {
        cheDoXemText = choXemLaiBai ? "Ôn tập (Cho xem lại bài)" : "Ôn tập (Khóa xem lại bài)";
      }

      sheetDeThi.getRange(rowNum, cols.reviewCol + 1).setValue(cheDoXemText);
      writeFullExamJson(sheetDeThi, rowNum, cols.jsonCol + 1, JSON.stringify(duLieuDeObj));

      return createJsonResponse({
        success: true,
        message: choXemLaiBai 
          ? "Đã MỞ quyền xem lại bài thi & đáp án cho học sinh!" 
          : "Đã KHÓA quyền xem lại bài thi của học sinh!",
        maDe: maDe,
        choXemLaiBai: choXemLaiBai,
        cheDoXemText: cheDoXemText,
        cheDoThi: cheDoThi
      });
    }
  }

  return createJsonResponse({ success: false, message: "Không tìm thấy đề thi: " + maDe });
}

/**
 * Lấy kết quả làm bài của học sinh theo giáo viên và bài kiểm tra
 */
function handleGetTeacherResults(payload) {
  const ss = getSpreadsheet();
  const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  if (!sheetKetQua) {
    return createJsonResponse({ success: true, results: [] });
  }

  ensureKetQuaSheetColumns(sheetKetQua);
  const colMap = getKetQuaColMap(sheetKetQua);

  const usernameGV = String(payload.usernameGV || "").trim().toLowerCase();
  const maDeFilter = String(payload.maDe || "").trim();
  const usernameHSFilter = String(payload.usernameHS || payload.maHS || "").trim().toLowerCase();

  const data = sheetKetQua.getDataRange().getValues();
  const results = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const rowMaDe = String(row[colMap.colMaDe] || "").trim();
    const rowHS = String(row[colMap.colHS] || "").trim().toLowerCase();

    // Tối ưu hóa siêu tốc: Nếu có lọc theo học sinh, bỏ qua ngay các dòng khác mà không cần parse JSON
    if (usernameHSFilter && !isSameStudentAccount(rowHS, usernameHSFilter)) {
      continue;
    }

    // Trên Sheet cá nhân của Giáo viên, toàn bộ kết quả trong DATA_KETQUA đều thuộc phạm vi quản lý của GV này
    // (Tránh lỗi ẩn mất điểm "Chưa làm" khi đề được chia sẻ/copy gắn mã GV khác ở cột I)
    if (!maDeFilter || maDeFilter.toUpperCase() === "ALL" || rowMaDe.toUpperCase() === maDeFilter.toUpperCase()) {
        let chiTietParsed = [];
        let baiLamTuLuan = [];
        let diemTLNFromDetail = null;
        try {
          const rawDetail = JSON.parse(row[colMap.colChiTiet] || "[]");
          if (rawDetail && typeof rawDetail === "object" && !Array.isArray(rawDetail)) {
            chiTietParsed = rawDetail.tracNghiem || [];
            baiLamTuLuan = rawDetail.tuLuan || [];
            if (rawDetail.diemTLN !== undefined && rawDetail.diemTLN !== null && rawDetail.diemTLN !== "") {
              const pTLNDet = parseFloat(String(rawDetail.diemTLN).replace(",", "."));
              if (!isNaN(pTLNDet)) diemTLNFromDetail = Math.round(pTLNDet * 100) / 100;
            }
          } else {
            chiTietParsed = rawDetail;
          }
        } catch (e) {
          chiTietParsed = [];
          baiLamTuLuan = [];
        }

        const rawDiemTN = row[colMap.colDiemTN];
        let diemTN = 0;
        if (rawDiemTN !== "" && rawDiemTN !== null && rawDiemTN !== undefined) {
          const parsedTN = parseFloat(String(rawDiemTN).replace(",", "."));
          if (!isNaN(parsedTN)) diemTN = Math.round(parsedTN * 100) / 100;
        }

        let diemTL = null;
        if (colMap.colDiemTL !== -1) {
          const rawTL = row[colMap.colDiemTL];
          if (rawTL !== "" && rawTL !== null && rawTL !== undefined) {
            const parsedTL = parseFloat(String(rawTL).replace(",", "."));
            if (!isNaN(parsedTL)) diemTL = Math.round(parsedTL * 100) / 100;
          }
        }

        let diemTLN = null;
        if (colMap.colDiemTLN !== -1) {
          const rawTLN = row[colMap.colDiemTLN];
          if (rawTLN !== "" && rawTLN !== null && rawTLN !== undefined) {
            const parsedTLN = parseFloat(String(rawTLN).replace(",", "."));
            if (!isNaN(parsedTLN)) diemTLN = Math.round(parsedTLN * 100) / 100;
          }
        }
        if (diemTLN === null && diemTLNFromDetail !== null) {
          diemTLN = diemTLNFromDetail;
        }

        let tongDiem = null;
        if (colMap.colTongDiem !== -1) {
          const rawTD = row[colMap.colTongDiem];
          if (rawTD !== "" && rawTD !== null && rawTD !== undefined) {
            const parsedTD = parseFloat(String(rawTD).replace(",", "."));
            if (!isNaN(parsedTD)) tongDiem = Math.round(parsedTD * 100) / 100;
          }
        }
        if (tongDiem === null) {
          tongDiem = (diemTL !== null || diemTLN !== null)
            ? Math.round((diemTN + (diemTL || 0) + (diemTLN || 0)) * 100) / 100
            : diemTN;
        }

        results.push({
          usernameHS: String(row[colMap.colHS] || ""),
          lop: String(row[colMap.colLop] || ""),
          hoTen: String(row[colMap.colHoTen] || ""),
          ngaySinh: formatBirthDateValue(row[colMap.colNgaySinh]),
          gioiTinh: String(row[colMap.colGioiTinh] || ""),
          truong: String(row[colMap.colTruong] || ""),
          thoiGianDangNhap: formatDateValue(row[colMap.colDangNhap]),
          maDe: rowMaDe,
          usernameGV: String(row[colMap.colGV] || ""),
          diemTong: diemTN,
          diemTracNghiem: diemTN,
          diemTuLuan: diemTL,
          diemTLN: diemTLN,
          diemTraLoiNgan: diemTLN,
          tongDiem: tongDiem,
          soCauDungSai: String(row[colMap.colSoCau] || ""),
          thoiGianNop: formatDateValue(row[colMap.colThoiGianNop]),
          chiTietTraLoi: JSON.stringify(chiTietParsed),
          baiLamTuLuan: baiLamTuLuan
        });
    }
  }

  return createJsonResponse({
    success: true,
    results: results
  });
}

/**
 * Nhập điểm tự luận từ file Excel tải lên và gắn vào Sheet DATA_KETQUA (và DATA_TULUAN)
 * Dò tìm theo: Mã đề thi, Tài khoản HS (hoặc Họ tên), Tài khoản GV
 */
function handleImportEssayScores(payload) {
  const ss = getSpreadsheet();
  const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  if (!sheetKetQua) {
    return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_KETQUA!" });
  }

  ensureKetQuaSheetColumns(sheetKetQua);
  const colMap = getKetQuaColMap(sheetKetQua);

  const usernameGV = String(payload.usernameGV || "").trim().toLowerCase();
  const maDeFilter = String(payload.maDe || "").trim().toLowerCase();
  const scoresList = Array.isArray(payload.scores) ? payload.scores : [];

  if (scoresList.length === 0) {
    return createJsonResponse({ success: false, message: "Danh sách điểm tự luận trong file trống!" });
  }

  const data = sheetKetQua.getDataRange().getValues();
  let updatedCount = 0;
  const updatedRecords = [];

  scoresList.forEach(item => {
    const rawScore = (item.diemTuLuan !== undefined && item.diemTuLuan !== null) ? item.diemTuLuan : item.diem;
    const isBlank = (rawScore === "" || rawScore === null || rawScore === undefined || String(rawScore).trim() === "");

    let scoreTL = null;
    if (!isBlank) {
      const parsedScore = parseFloat(String(rawScore).replace(",", "."));
      if (!isNaN(parsedScore)) {
        scoreTL = Math.round(parsedScore * 100) / 100;
      } else {
        return; // Bỏ qua nếu điểm không hợp lệ
      }
    }

    const itemHS = String(item.usernameHS || item.taiKhoanHS || item.maHS || item.username || "").trim().toLowerCase();
    const itemName = String(item.hoTen || item.name || "").trim().toLowerCase();
    const itemClass = String(item.lop || "").trim().toUpperCase();
    const itemMaDe = String(item.maDe || maDeFilter || "").trim().toLowerCase();

    for (let i = data.length - 1; i >= 1; i--) {
      const row = data[i];
      const rowMaDe = String(row[colMap.colMaDe] || "").trim().toLowerCase();
      const rowHS = String(row[colMap.colHS] || "").trim().toLowerCase();
      const rowName = String(row[colMap.colHoTen] || "").trim().toLowerCase();
      const rowClass = String(row[colMap.colLop] || "").trim().toUpperCase();
      const rowGV = String(row[colMap.colGV] || "").trim().toLowerCase();

      // 1. So khớp Mã đề thi
      if (itemMaDe && itemMaDe !== "all" && rowMaDe && rowMaDe !== itemMaDe) {
        continue;
      }

      // 2. Trên Sheet cá nhân của GV, không loại bỏ dòng nếu cột GV gắn mã cũ/admin
      // (Khớp học sinh và mã đề là đủ)

      // 3. So khớp Học sinh (ưu tiên mã tài khoản, fallback họ tên + lớp)
      let isMatchStudent = false;
      if (itemHS && rowHS && (itemHS === rowHS || isSameStudentAccount(rowHS, itemHS))) {
        isMatchStudent = true;
      } else if (itemName && rowName && itemName === rowName) {
        if (!itemClass || !rowClass || itemClass === rowClass) {
          isMatchStudent = true;
        }
      }

      if (isMatchStudent) {
        const rowIdx = i + 1; // 1-based index in Sheet
        const rawDiemTN = row[colMap.colDiemTN];
        let diemTN = 0;
        if (rawDiemTN !== "" && rawDiemTN !== null && rawDiemTN !== undefined) {
          const parsedTN = parseFloat(String(rawDiemTN).replace(",", "."));
          if (!isNaN(parsedTN)) diemTN = parsedTN;
        }

        if (scoreTL !== null) {
          let existingTLN = 0;
          if (colMap.colDiemTLN !== -1) {
            const rawExistingTLN = row[colMap.colDiemTLN];
            if (rawExistingTLN !== "" && rawExistingTLN !== null && rawExistingTLN !== undefined) {
              const pTLN = parseFloat(String(rawExistingTLN).replace(",", "."));
              if (!isNaN(pTLN)) existingTLN = pTLN;
            }
          } else if (colMap.colChiTiet !== -1 && row[colMap.colChiTiet]) {
            try {
              const dtObj = JSON.parse(row[colMap.colChiTiet]);
              if (dtObj && !Array.isArray(dtObj) && dtObj.diemTLN !== undefined && dtObj.diemTLN !== null && dtObj.diemTLN !== "") {
                const pTLN = parseFloat(String(dtObj.diemTLN).replace(",", "."));
                if (!isNaN(pTLN)) existingTLN = pTLN;
              }
            } catch (eTLN) {}
          }
          // Có ghi điểm (kể cả số 0): ghi số điểm vào Sheet
          const tongDiem = Math.round((diemTN + scoreTL + existingTLN) * 100) / 100;
          sheetKetQua.getRange(rowIdx, colMap.colDiemTL + 1).setValue(scoreTL);
          sheetKetQua.getRange(rowIdx, colMap.colTongDiem + 1).setValue(tongDiem);

          data[i][colMap.colDiemTL] = scoreTL;
          data[i][colMap.colTongDiem] = tongDiem;

          updatedCount++;
          updatedRecords.push({ usernameHS: rowHS, hoTen: rowName, diemTL: scoreTL, tongDiem: tongDiem });
        } else {
          let existingTLN = 0;
          if (colMap.colDiemTLN !== -1) {
            const rawExistingTLN = row[colMap.colDiemTLN];
            if (rawExistingTLN !== "" && rawExistingTLN !== null && rawExistingTLN !== undefined) {
              const pTLN = parseFloat(String(rawExistingTLN).replace(",", "."));
              if (!isNaN(pTLN)) existingTLN = pTLN;
            }
          } else if (colMap.colChiTiet !== -1 && row[colMap.colChiTiet]) {
            try {
              const dtObj = JSON.parse(row[colMap.colChiTiet]);
              if (dtObj && !Array.isArray(dtObj) && dtObj.diemTLN !== undefined && dtObj.diemTLN !== null && dtObj.diemTLN !== "") {
                const pTLN = parseFloat(String(dtObj.diemTLN).replace(",", "."));
                if (!isNaN(pTLN)) existingTLN = pTLN;
              }
            } catch (eTLN) {}
          }
          const tongWithTLN = Math.round((diemTN + existingTLN) * 100) / 100;
          // Trong file cột điểm tự luận KHÔNG CÓ (ô trống): KHÔNG ghi 0 vào Sheet mà ĐỂ TRỐNG ô ("")
          sheetKetQua.getRange(rowIdx, colMap.colDiemTL + 1).setValue("");
          sheetKetQua.getRange(rowIdx, colMap.colTongDiem + 1).setValue(tongWithTLN);

          data[i][colMap.colDiemTL] = "";
          data[i][colMap.colTongDiem] = tongWithTLN;

          updatedCount++;
          updatedRecords.push({ usernameHS: rowHS, hoTen: rowName, diemTL: "", tongDiem: tongWithTLN });
        }
        break;
      }
    }
  });

  // Đồng thời cập nhật vào Sheet DATA_TULUAN nếu có
  try {
    const sheetTuLuan = ss.getSheetByName(SHEETS.TULUAN);
    if (sheetTuLuan) {
      const dataTL = sheetTuLuan.getDataRange().getValues();
      const headerTL = dataTL[0] || [];
      let colDiemTL_InTuLuan = -1;
      let colNhanXet_InTuLuan = -1;
      let colMaDe_TL = 7;
      let colHS_TL = 0;

      for (let c = 0; c < headerTL.length; c++) {
        const h = String(headerTL[c] || "").trim().toLowerCase();
        if (h.includes("điểm tự luận") || h.includes("gv chấm")) colDiemTL_InTuLuan = c;
        if (h.includes("nhận xét")) colNhanXet_InTuLuan = c;
        if (h.includes("mã đề")) colMaDe_TL = c;
        if (h.includes("tài khoản hs") || h.includes("mã hs")) colHS_TL = c;
      }

      if (colDiemTL_InTuLuan !== -1) {
        scoresList.forEach(item => {
          const rawScore = (item.diemTuLuan !== undefined && item.diemTuLuan !== null) ? item.diemTuLuan : item.diem;
          const isBlank = (rawScore === "" || rawScore === null || rawScore === undefined || String(rawScore).trim() === "");
          let scoreTL = null;
          if (!isBlank) {
            const parsedScore = parseFloat(String(rawScore).replace(",", "."));
            if (!isNaN(parsedScore)) scoreTL = Math.round(parsedScore * 100) / 100;
          }

          const itemHS = String(item.usernameHS || item.taiKhoanHS || item.maHS || "").trim().toLowerCase();
          const itemMaDe = String(item.maDe || maDeFilter || "").trim().toLowerCase();
          const itemNhanXet = String(item.nhanXet || "").trim();

          for (let i = dataTL.length - 1; i >= 1; i--) {
            const row = dataTL[i];
            const rHS = String(row[colHS_TL] || "").trim().toLowerCase();
            const rMaDe = String(row[colMaDe_TL] || "").trim().toLowerCase();
            if (rHS === itemHS && (!itemMaDe || itemMaDe === "all" || rMaDe === itemMaDe)) {
              if (scoreTL !== null) {
                sheetTuLuan.getRange(i + 1, colDiemTL_InTuLuan + 1).setValue(scoreTL);
              } else {
                sheetTuLuan.getRange(i + 1, colDiemTL_InTuLuan + 1).setValue("");
              }
              if (colNhanXet_InTuLuan !== -1 && itemNhanXet) {
                sheetTuLuan.getRange(i + 1, colNhanXet_InTuLuan + 1).setValue(itemNhanXet);
              }
              break;
            }
          }
        });
      }
    }
  } catch (eTL) {
    Logger.log("Lỗi đồng bộ DATA_TULUAN: " + eTL);
  }

  SpreadsheetApp.flush();

  return createJsonResponse({
    success: true,
    message: `Đã cập nhật điểm tự luận thành công cho ${updatedCount} học sinh vào Sheet DATA_KETQUA!`,
    updatedCount: updatedCount,
    totalRecords: scoresList.length
  });
}

/**
 * Nhập điểm Câu Trả Lời Ngắn (GV chấm thủ công) từ file Excel vào DATA_KETQUA
 */
function handleImportShortAnswerScores(payload) {
  const ss = getSpreadsheet();
  const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  if (!sheetKetQua) {
    return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_KETQUA!" });
  }

  ensureKetQuaSheetColumns(sheetKetQua);
  const colMap = getKetQuaColMap(sheetKetQua);

  if (colMap.colDiemTLN === -1) {
    const newCol1Based = Math.max(sheetKetQua.getLastColumn(), 15) + 1;
    sheetKetQua.getRange(1, newCol1Based).setValue("Điểm TL Ngắn");
    sheetKetQua.getRange(1, newCol1Based).setFontWeight("bold").setBackground("#fef3c7");
    colMap.colDiemTLN = newCol1Based - 1;
  }

  const usernameGV = String(payload.usernameGV || "").trim().toLowerCase();
  const maDeFilter = String(payload.maDe || "").trim().toLowerCase();
  const scoresList = Array.isArray(payload.scores) ? payload.scores : [];

  if (scoresList.length === 0) {
    return createJsonResponse({ success: false, message: "Danh sách điểm câu trả lời ngắn trong file trống!" });
  }

  const data = sheetKetQua.getDataRange().getValues();
  let updatedCount = 0;

  scoresList.forEach(item => {
    const rawScore = (item.diemTLN !== undefined && item.diemTLN !== null)
      ? item.diemTLN
      : ((item.diemTraLoiNgan !== undefined && item.diemTraLoiNgan !== null) ? item.diemTraLoiNgan : item.diem);
    const isBlank = (rawScore === "" || rawScore === null || rawScore === undefined || String(rawScore).trim() === "");

    let scoreTLN = null;
    if (!isBlank) {
      const parsedScore = parseFloat(String(rawScore).replace(",", "."));
      if (!isNaN(parsedScore)) {
        scoreTLN = Math.round(parsedScore * 100) / 100;
      } else {
        return;
      }
    }

    const itemHS = String(item.usernameHS || item.taiKhoanHS || item.maHS || item.username || "").trim().toLowerCase();
    const itemName = String(item.hoTen || item.name || "").trim().toLowerCase();
    const itemClass = String(item.lop || "").trim().toUpperCase();
    const itemMaDe = String(item.maDe || maDeFilter || "").trim().toLowerCase();

    for (let i = data.length - 1; i >= 1; i--) {
      const row = data[i];
      const rowMaDe = String(row[colMap.colMaDe] || "").trim().toLowerCase();
      const rowHS = String(row[colMap.colHS] || "").trim().toLowerCase();
      const rowName = String(row[colMap.colHoTen] || "").trim().toLowerCase();
      const rowClass = String(row[colMap.colLop] || "").trim().toUpperCase();
      const rowGV = String(row[colMap.colGV] || "").trim().toLowerCase();

      if (itemMaDe && itemMaDe !== "all" && rowMaDe && rowMaDe !== itemMaDe) continue;
      // Trên Sheet cá nhân của GV, bỏ qua ràng buộc rowGV để vẫn nhập điểm được cho đề chia sẻ/copy

      let isMatchStudent = false;
      if (itemHS && rowHS && (itemHS === rowHS || isSameStudentAccount(rowHS, itemHS))) {
        isMatchStudent = true;
      } else if (itemName && rowName && itemName === rowName) {
        if (!itemClass || !rowClass || itemClass === rowClass) {
          isMatchStudent = true;
        }
      }

      if (isMatchStudent) {
        const rowIdx = i + 1;
        const rawDiemTN = row[colMap.colDiemTN];
        let diemTN = 0;
        if (rawDiemTN !== "" && rawDiemTN !== null && rawDiemTN !== undefined) {
          const parsedTN = parseFloat(String(rawDiemTN).replace(",", "."));
          if (!isNaN(parsedTN)) diemTN = parsedTN;
        }

        let existingTL = 0;
        if (colMap.colDiemTL !== -1) {
          const rawExistingTL = row[colMap.colDiemTL];
          if (rawExistingTL !== "" && rawExistingTL !== null && rawExistingTL !== undefined) {
            const parsedTL = parseFloat(String(rawExistingTL).replace(",", "."));
            if (!isNaN(parsedTL)) existingTL = parsedTL;
          }
        }

        const tongDiem = (scoreTLN !== null)
          ? Math.round((diemTN + existingTL + scoreTLN) * 100) / 100
          : Math.round((diemTN + existingTL) * 100) / 100;

        sheetKetQua.getRange(rowIdx, colMap.colDiemTLN + 1).setValue(scoreTLN !== null ? scoreTLN : "");
        sheetKetQua.getRange(rowIdx, colMap.colTongDiem + 1).setValue(tongDiem);

        if (colMap.colChiTiet !== -1) {
          try {
            let detailObj = {};
            const curDetailStr = row[colMap.colChiTiet];
            if (curDetailStr) {
              const parsed = JSON.parse(curDetailStr);
              if (Array.isArray(parsed)) {
                detailObj = { tracNghiem: parsed, tuLuan: [] };
              } else if (parsed && typeof parsed === "object") {
                detailObj = parsed;
              }
            }
            if (scoreTLN !== null) {
              detailObj.diemTLN = scoreTLN;
            } else {
              delete detailObj.diemTLN;
            }
            const updatedJson = JSON.stringify(detailObj);
            sheetKetQua.getRange(rowIdx, colMap.colChiTiet + 1).setValue(updatedJson);
            data[i][colMap.colChiTiet] = updatedJson;
          } catch (eJson) {}
        }

        data[i][colMap.colDiemTLN] = scoreTLN !== null ? scoreTLN : "";
        data[i][colMap.colTongDiem] = tongDiem;
        updatedCount++;
        break;
      }
    }
  });

  SpreadsheetApp.flush();

  return createJsonResponse({
    success: true,
    message: `Đã cập nhật điểm Câu trả lời ngắn cho ${updatedCount} học sinh vào Sheet DATA_KETQUA!`,
    updatedCount: updatedCount,
    totalRecords: scoresList.length
  });
}

/**
 * Lấy danh sách học sinh thuộc các lớp mà giáo viên giảng dạy
 */
function handleGetStudentsForTeacher(payload) {
  const ss = getSpreadsheet();
  const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
  const sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);

  if (!sheetHS) {
    return createJsonResponse({ success: true, students: [] });
  }

  const usernameGV = String(payload.usernameGV || "").trim().toLowerCase();
  
  // Trên Sheet cá nhân của Giáo viên, toàn bộ học sinh trong Sheet DATA_HOCSINH đều thuộc quyền quản lý của Giáo viên
  // Mặc định lấy toàn bộ học sinh để đồng bộ và quản lý đầy đủ, trừ khi payload yêu cầu lọc cụ thể theo 1 lớp
  const targetClassFilter = payload && payload.lop ? String(payload.lop).trim().toUpperCase() : "";
  const isAll = !targetClassFilter || targetClassFilter === "ALL" || targetClassFilter === "TẤT CẢ";
  const allowedClasses = targetClassFilter ? [targetClassFilter] : [];

  const dataHS = sheetHS.getDataRange().getValues();
  const students = [];
  const cols = getHocSinhColMap(sheetHS);

  // DATA_HOCSINH: tự động map đúng cột thông qua getHocSinhColMap (hỗ trợ cả Sheet có thêm cột STT ở cột A)
  for (let i = 1; i < dataHS.length; i++) {
    const row = dataHS[i];
    const formattedClass = formatClassValue(row[cols.colClass]);
    const rowClass = formattedClass.trim().toUpperCase();

    if (isAll || allowedClasses.includes(rowClass)) {
      students.push({
        username: String(row[cols.colUser] !== null && row[cols.colUser] !== undefined ? row[cols.colUser] : "").trim(),
        password: String(row[cols.colPass] !== null && row[cols.colPass] !== undefined ? row[cols.colPass] : "").trim(),
        lop: formattedClass,
        hoTen: String(row[cols.colName] || "").trim(),
        ngaySinh: formatBirthDateValue(row[cols.colDob]),
        gioiTinh: String(row[cols.colGender] || "").trim(),
        truong: String(row[cols.colSchool] || "").trim()
      });
    }
  }

  const uniqueClasses = [];
  students.forEach(s => {
    if (s.lop && !uniqueClasses.includes(s.lop)) {
      uniqueClasses.push(s.lop);
    }
  });

  let allowedClassesStr = "";
  if (sheetGV) {
    try {
      const gvCols = getGiaoVienColMap(sheetGV);
      const dataGV = sheetGV.getDataRange().getValues();
      for (let i = 1; i < dataGV.length; i++) {
        if (isSameTeacherAccount(dataGV[i][gvCols.colUser], usernameGV)) {
          allowedClassesStr = String(dataGV[i][gvCols.colClass] || "").trim();
          break;
        }
      }
    } catch (eGv) {
      Logger.log("Lỗi đọc lớp từ sheetGV: " + eGv);
    }
  }
  if (!allowedClassesStr && uniqueClasses.length > 0) {
    allowedClassesStr = uniqueClasses.join(", ");
  }

  return createJsonResponse({
    success: true,
    students: students,
    classes: uniqueClasses,
    allowedClasses: allowedClassesStr
  });
}

/**
 * Đổi mật khẩu học sinh và cập nhật trực tiếp lên DATA_HOCSINH Google Sheets
 */
function handleUpdateStudentPassword(payload) {
  const ss = getSpreadsheet();
  const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);

  if (!sheetHS) {
    return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_HOCSINH!" });
  }

  const usernameHS = String(payload.usernameHS || "").trim();
  const oldPassword = payload.oldPassword !== undefined ? String(payload.oldPassword).trim() : null;
  const newPassword = String(payload.newPassword || "").trim();

  if (!usernameHS) {
    return createJsonResponse({ success: false, message: "Thiếu mã tài khoản học sinh!" });
  }

  if (!newPassword) {
    return createJsonResponse({ success: false, message: "Mật khẩu mới không được để trống!" });
  }

  const dataHS = sheetHS.getDataRange().getValues();
  for (let i = 1; i < dataHS.length; i++) {
    if (String(dataHS[i][0]).trim().toUpperCase() === usernameHS.toUpperCase()) {
      const currentPass = String(dataHS[i][1] !== null && dataHS[i][1] !== undefined ? dataHS[i][1] : "").trim();
      
      // Nếu có truyền oldPassword (học sinh tự đổi) thì kiểm tra mật khẩu cũ
      if (oldPassword !== null && currentPass !== oldPassword) {
        return createJsonResponse({
          success: false,
          message: "Mật khẩu hiện tại không chính xác! Vui lòng nhập đúng mật khẩu cũ."
        });
      }

      // Cột 2 (index 1) là Mật khẩu (Range bắt đầu từ 1, nên là cột 2)
      sheetHS.getRange(i + 1, 2).setValue(newPassword);

      const hoTen = String(dataHS[i][3] || usernameHS);
      return createJsonResponse({
        success: true,
        message: `Đã đổi mật khẩu thành công cho học sinh "${hoTen}" (${usernameHS})!`,
        usernameHS: usernameHS,
        newPassword: newPassword
      });
    }
  }

  return createJsonResponse({
    success: false,
    message: "Không tìm thấy học sinh có mã tài khoản: " + usernameHS
  });
}

/**
 * Đổi mật khẩu hàng loạt cho học sinh theo Lớp / Khối
 */
function handleBatchUpdateStudentPasswords(payload) {
  const ss = getSpreadsheet();
  const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
  if (!sheetHS) {
    return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_HOCSINH!" });
  }

  // Lấy danh sách lớp được chọn (hỗ trợ cả mảng hoặc chuỗi phân tách bởi dấu phẩy)
  var rawClasses = payload.classes;
  var selectedClasses = [];
  if (Array.isArray(rawClasses)) {
    selectedClasses = rawClasses.map(function(c) { return String(c).trim().toUpperCase(); }).filter(Boolean);
  } else if (typeof rawClasses === "string" && rawClasses.trim()) {
    selectedClasses = rawClasses.split(/[,;\s]+/).map(function(c) { return String(c).trim().toUpperCase(); }).filter(Boolean);
  }

  if (selectedClasses.length === 0) {
    return createJsonResponse({ success: false, message: "Vui lòng chọn ít nhất một lớp học để đổi mật khẩu!" });
  }

  var type = String(payload.type || "birthdate").trim().toLowerCase();
  var customPassword = String(payload.customPassword || "").trim();
  var birthdateFormat = String(payload.birthdateFormat || "ddmmyyyy").trim().toLowerCase();
  var fallbackPassword = String(payload.fallbackPassword || "123456").trim();

  if (type === "custom" && !customPassword) {
    return createJsonResponse({ success: false, message: "Vui lòng nhập mật khẩu chung mới!" });
  }

  var dataRange = sheetHS.getDataRange();
  var dataHS = dataRange.getValues();
  if (!dataHS || dataHS.length <= 1) {
    return createJsonResponse({ success: false, message: "Danh sách học sinh trên Sheet DATA_HOCSINH đang trống!" });
  }

  var updatedCount = 0;
  var passwordColumnValues = [];

  for (var i = 1; i < dataHS.length; i++) {
    var row = dataHS[i];
    var formattedClass = formatClassValue(row[2]);
    var rowClass = String(formattedClass || "").trim().toUpperCase();
    var currentPass = row[1];

    if (selectedClasses.indexOf(rowClass) !== -1) {
      var newPass = "";
      if (type === "birthdate") {
        var rawDate = formatBirthDateValue(row[4]);
        if (rawDate) {
          var dateStr = String(rawDate).trim();
          if (dateStr.indexOf(" ") !== -1) dateStr = dateStr.split(" ")[0].trim();
          if (dateStr.indexOf("T") !== -1) dateStr = dateStr.split("T")[0].trim();
          var parts = dateStr.split(/[\/\-\.]/);
          if (parts.length >= 3) {
            var day = parts[0].length === 1 ? "0" + parts[0] : parts[0];
            var month = parts[1].length === 1 ? "0" + parts[1] : parts[1];
            var year = parts[2];
            if (year.length === 2) year = "20" + year;

            if (birthdateFormat === "dd/mm/yyyy") {
              newPass = day + "/" + month + "/" + year;
            } else {
              newPass = day + month + year;
            }
          } else {
            var digits = dateStr.replace(/\D/g, "");
            if (digits.length === 8) {
              if (birthdateFormat === "dd/mm/yyyy") {
                newPass = digits.substring(0, 2) + "/" + digits.substring(2, 4) + "/" + digits.substring(4);
              } else {
                newPass = digits;
              }
            } else {
              newPass = fallbackPassword;
            }
          }
        } else {
          newPass = fallbackPassword;
        }
      } else {
        newPass = customPassword;
      }

      passwordColumnValues.push([String(newPass)]);
      updatedCount++;
    } else {
      passwordColumnValues.push([currentPass !== null && currentPass !== undefined ? String(currentPass) : ""]);
    }
  }

  if (updatedCount > 0 && passwordColumnValues.length > 0) {
    // Đặt định dạng văn bản cho cột B và ghi hàng loạt dữ liệu mới
    var range = sheetHS.getRange(2, 2, passwordColumnValues.length, 1);
    range.setNumberFormat("@");
    range.setValues(passwordColumnValues);
  }

  return createJsonResponse({
    success: true,
    message: "Đã đổi mật khẩu thành công cho " + updatedCount + " học sinh thuộc " + selectedClasses.length + " lớp được chọn!",
    updatedCount: updatedCount,
    classes: selectedClasses
  });
}

/**
 * Đổi mật khẩu giáo viên và cập nhật trực tiếp lên DATA_GIAOVIEN Google Sheets
 */
function handleUpdateTeacherPassword(payload) {
  const ss = getSpreadsheet();
  const sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);

  if (!sheetGV) {
    return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_GIAOVIEN!" });
  }

  const usernameGV = String(payload.usernameGV || "").trim();
  const oldPassword = payload.oldPassword !== undefined ? String(payload.oldPassword).trim() : null;
  const newPassword = String(payload.newPassword || "").trim();

  if (!usernameGV) {
    return createJsonResponse({ success: false, message: "Thiếu mã tài khoản giáo viên!" });
  }

  if (!newPassword) {
    return createJsonResponse({ success: false, message: "Mật khẩu mới không được để trống!" });
  }

  const dataGV = sheetGV.getDataRange().getValues();
  // Sheet DATA_GIAOVIEN: Cột 0: Tài khoản GV | Cột 1: Mật khẩu | Cột 2: Họ tên GV | Cột 3: Lớp giảng dạy | Cột 4: Trường
  for (let i = 1; i < dataGV.length; i++) {
    if (String(dataGV[i][0]).trim().toUpperCase() === usernameGV.toUpperCase()) {
      const currentPass = String(dataGV[i][1] !== null && dataGV[i][1] !== undefined ? dataGV[i][1] : "").trim();

      // Nếu có truyền oldPassword thì kiểm tra mật khẩu cũ
      if (oldPassword !== null && currentPass !== oldPassword) {
        return createJsonResponse({
          success: false,
          message: "Mật khẩu hiện tại không chính xác! Vui lòng kiểm tra lại."
        });
      }

      // Cột 2 (index 1) là Mật khẩu
      sheetGV.getRange(i + 1, 2).setValue(newPassword);

      const hoTen = String(dataGV[i][2] || usernameGV);
      return createJsonResponse({
        success: true,
        message: `Đã đổi mật khẩu thành công cho giáo viên "${hoTen}" (${usernameGV})!`,
        usernameGV: usernameGV,
        newPassword: newPassword
      });
    }
  }

  return createJsonResponse({
    success: false,
    message: "Không tìm thấy giáo viên có mã tài khoản: " + usernameGV
  });
}

// ============================================================================
// MODULE 3: XỬ LÝ DÀNH CHO HỌC SINH
// ============================================================================

/**
 * Lấy danh sách đề thi đang "Mở" phù hợp với lớp của học sinh
 */
function handleGetStudentExams(payload) {
  const ss = getSpreadsheet();
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);
  if (!sheetDeThi) {
    return createJsonResponse({ success: true, exams: [] });
  }

  ensureDeThiSheetColumns(sheetDeThi);
  const cols = getDeThiColumnIndexes(sheetDeThi);

  const studentClass = formatClassValue(payload.lop || "").trim().toUpperCase();
  const requestedTeacher = String(payload.usernameGV || "").trim();
  const usernameHS = String(payload.usernameHS || "").trim();

  // Tra cứu lịch sử nộp bài của học sinh này từ DATA_KETQUA
  const submittedExamsMap = {};
  const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  if (sheetKetQua && usernameHS) {
    try {
      ensureKetQuaSheetColumns(sheetKetQua);
      const colMap = getKetQuaColMap(sheetKetQua);
      const kqData = sheetKetQua.getDataRange().getValues();

      for (let r = 1; r < kqData.length; r++) {
        const rHs = String(kqData[r][colMap.colHS] || "").trim();
        const rMaDe = String(kqData[r][colMap.colMaDe] || "").trim();
        if (rMaDe && isSameStudentAccount(rHs, usernameHS)) {
          const rawDiemTN = kqData[r][colMap.colDiemTN];
          let numDiemTN = null;
          if (rawDiemTN !== "" && rawDiemTN !== null && rawDiemTN !== undefined) {
            const parsedTN = parseFloat(String(rawDiemTN).replace(",", "."));
            if (!isNaN(parsedTN)) numDiemTN = Math.round(parsedTN * 100) / 100;
          }

          let numDiemTL = null;
          if (colMap.colDiemTL !== -1) {
            const rawTL = kqData[r][colMap.colDiemTL];
            if (rawTL !== "" && rawTL !== null && rawTL !== undefined) {
              const parsedTL = parseFloat(String(rawTL).replace(",", "."));
              if (!isNaN(parsedTL)) numDiemTL = Math.round(parsedTL * 100) / 100;
            }
          }

          let chiTietParsed = [];
          let baiLamTuLuan = [];
          let numDiemTLN = null;
          if (colMap.colDiemTLN !== -1) {
            const rawTLN = kqData[r][colMap.colDiemTLN];
            if (rawTLN !== "" && rawTLN !== null && rawTLN !== undefined) {
              const parsedTLN = parseFloat(String(rawTLN).replace(",", "."));
              if (!isNaN(parsedTLN)) numDiemTLN = Math.round(parsedTLN * 100) / 100;
            }
          }
          if (colMap.colChiTiet !== -1 && kqData[r][colMap.colChiTiet]) {
            try {
              const rawDetail = JSON.parse(kqData[r][colMap.colChiTiet]);
              if (rawDetail && typeof rawDetail === "object" && !Array.isArray(rawDetail)) {
                chiTietParsed = rawDetail.tracNghiem || [];
                baiLamTuLuan = rawDetail.tuLuan || [];
                if (numDiemTLN === null && rawDetail.diemTLN !== undefined && rawDetail.diemTLN !== null && rawDetail.diemTLN !== "") {
                  const pTLN = parseFloat(String(rawDetail.diemTLN).replace(",", "."));
                  if (!isNaN(pTLN)) numDiemTLN = Math.round(pTLN * 100) / 100;
                }
              } else if (Array.isArray(rawDetail)) {
                chiTietParsed = rawDetail;
              }
            } catch (eDetail) {
              chiTietParsed = [];
              baiLamTuLuan = [];
            }
          }

          let numTongDiem = null;
          if (colMap.colTongDiem !== -1) {
            const rawTD = kqData[r][colMap.colTongDiem];
            if (rawTD !== "" && rawTD !== null && rawTD !== undefined) {
              const parsedTD = parseFloat(String(rawTD).replace(",", "."));
              if (!isNaN(parsedTD)) numTongDiem = Math.round(parsedTD * 100) / 100;
            }
          }
          if (numTongDiem === null) {
            if ((numDiemTL !== null || numDiemTLN !== null) && numDiemTN !== null) {
              numTongDiem = Math.round((numDiemTN + (numDiemTL || 0) + (numDiemTLN || 0)) * 100) / 100;
            } else if (numDiemTN !== null) {
              numTongDiem = numDiemTN;
            }
          }

          submittedExamsMap[rMaDe] = {
            daLam: true,
            diemTong: numTongDiem,
            tongDiem: numTongDiem,
            diemTN: (numDiemTN !== null ? numDiemTN : 0),
            diemTL: numDiemTL,
            diemTLN: numDiemTLN,
            soCauDungSai: String(kqData[r][colMap.colSoCau] || ""),
            thoiGianNop: formatDateValue(kqData[r][colMap.colThoiGianNop]),
            chiTietKetQua: chiTietParsed,
            baiLamTuLuan: baiLamTuLuan
          };
        }
      }
    } catch (eKq) {
      Logger.log("Lỗi tra cứu DATA_KETQUA trong getStudentExams: " + eKq);
    }
  }

  // Lập bản đồ tra cứu Họ tên Giáo viên từ DATA_GIAOVIEN và HUB_SERVERS (Ưu tiên lấy tên GV, không lấy SĐT/Mã GV)
  const teacherNameMap = {};
  const sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);
  if (sheetGV) {
    try {
      const gvData = sheetGV.getDataRange().getValues();
      if (gvData.length > 1) {
        const gvHeader = gvData[0];
        let colUser = 0;
        let colName = 2; // Cột 2 chuẩn: "Họ tên GV"
        for (let c = 0; c < gvHeader.length; c++) {
          const h = String(gvHeader[c] || "").trim().toLowerCase();
          if (h.includes("tài khoản") || h.includes("tk") || h.includes("mã gv") || h.includes("sđt") || h.includes("sdt")) {
            colUser = c;
          }
          if ((h.includes("tên") || h.includes("họ") || h.includes("giáo viên")) && !h.includes("tài khoản") && !h.includes("tk") && !h.includes("mã")) {
            colName = c;
          }
        }
        for (let r = 1; r < gvData.length; r++) {
          const uStr = String(gvData[r][colUser] || "").trim().toLowerCase();
          const nameStr = String(gvData[r][colName] || "").trim();
          if (uStr && nameStr) {
            teacherNameMap[uStr] = nameStr;
            teacherNameMap[uStr.replace(/^0+/, "")] = nameStr;
            teacherNameMap["0" + uStr.replace(/^0+/, "")] = nameStr;
          }
        }
      }
    } catch (eGv) {
      Logger.log("Lỗi tra cứu DATA_GIAOVIEN trong Code getStudentExams: " + eGv);
    }
  }

  const sheetHub = ss.getSheetByName(SHEETS.HUB_SERVERS);
  if (sheetHub) {
    try {
      const hubData = sheetHub.getDataRange().getValues();
      for (let r = 1; r < hubData.length; r++) {
        const uStr = String(hubData[r][0] || "").trim().toLowerCase();
        const nameStr = String(hubData[r][1] || "").trim();
        if (uStr && nameStr) {
          teacherNameMap[uStr] = nameStr;
          teacherNameMap[uStr.replace(/^0+/, "")] = nameStr;
          teacherNameMap["0" + uStr.replace(/^0+/, "")] = nameStr;
        }
      }
    } catch (eHub) {}
  }

  const data = sheetDeThi.getDataRange().getValues();
  const availableExams = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue;
    const maDe = String(row[0]).trim();

    const trangThai = String(row[5] || "").trim();
    const rawAllowedClasses = row[3];
    const allowedClasses = String(rawAllowedClasses || "").trim().toUpperCase();

    if (trangThai.toLowerCase() === "mở") {
      let isAllowed = false;
      if (!allowedClasses || allowedClasses === "TẤT CẢ" || allowedClasses === "ALL") {
        isAllowed = true;
      } else {
        const classList = allowedClasses.split(/[,;\s]+/).map(c => formatClassValue(c).trim().toUpperCase()).filter(Boolean);
        isAllowed = classList.includes(studentClass);
      }

      // Nếu client gửi kèm usernameGV thì lọc theo đúng giáo viên đó
      if (isAllowed && requestedTeacher) {
        if (!isSameTeacherAccount(row[2], requestedTeacher)) {
          isAllowed = false;
        }
      }

      if (isAllowed) {
        const cheDoXemText = String(row[cols.reviewCol] || "").trim();
        const cheDoXemDiemText = String(row[cols.scoreCol] || "").trim();
        const jsonRaw = readFullExamJson(row, cols.jsonCol);

        let duLieuDeParsed = {};
        try {
          duLieuDeParsed = typeof jsonRaw === "string" ? JSON.parse(jsonRaw) : (jsonRaw || {});
        } catch (e) {
          duLieuDeParsed = {};
        }

        let choXemLaiBai = true;
        if (cheDoXemText) {
          choXemLaiBai = cheDoXemText.indexOf("Khóa") === -1;
        } else {
          choXemLaiBai = (duLieuDeParsed.choXemLaiBai !== false);
        }

        let choXemDiem = true;
        if (cheDoXemDiemText) {
          choXemDiem = cheDoXemDiemText.indexOf("Khóa") === -1;
        } else {
          choXemDiem = (duLieuDeParsed.choXemDiem !== false);
        }

        let cheDoThi = "on_tap";
        if (duLieuDeParsed.cheDoThi) {
          cheDoThi = duLieuDeParsed.cheDoThi;
        } else if (cheDoXemText && (cheDoXemText.indexOf("Thi") !== -1 || cheDoXemText.indexOf("chính thức") !== -1)) {
          cheDoThi = "chinh_thuc";
        } else if (choXemLaiBai === false) {
          cheDoThi = "chinh_thuc";
        }

        const submittedInfo = submittedExamsMap[maDe] || null;
        const daLam = !!submittedInfo;

        const safeQuestions = (duLieuDeParsed.cauHoi || []).map((q, idx) => {
          const safeQ = {
            id: q.id || (idx + 1),
            noiDung: q.noiDung,
            loaiCauHoi: q.loaiCauHoi || "multiple_choice",
            diem: q.diem || 1,
            hinhAnh: q.hinhAnh || ""
          };

          if (daLam && choXemLaiBai) {
            safeQ.dapAnDung = q.dapAnDung;
            safeQ.loiGiai = q.loiGiai || "";
          }

          if (q.loaiCauHoi === "true_false") {
            safeQ.y = (q.y || []).map(item => {
              const yItem = {
                key: item.key,
                noiDung: item.noiDung,
                hinhAnh: item.hinhAnh || ""
              };
              if (daLam && choXemLaiBai) {
                yItem.dung = item.dung;
                yItem.dapAnDung = item.dapAnDung;
              }
              return yItem;
            });
          } else if (q.loaiCauHoi === "short_answer") {
            // Câu trả lời ngắn: không cần mảng phương án luaChon, giữ an toàn không lộ dapAnDung trước khi nộp bài
          } else {
            safeQ.luaChon = (q.luaChon || []).map(opt => ({
              key: opt.key,
              noiDung: opt.noiDung,
              hinhAnh: opt.hinhAnh || ""
            }));
          }
          return safeQ;
        });

        const rawTuLuan = duLieuDeParsed.tuLuan || {};
        const safeTuLuan = {
          linkForm: rawTuLuan.linkForm || "",
          noiDung: rawTuLuan.noiDung || "",
          hinhAnh: rawTuLuan.hinhAnh || "",
          danhSachCauHoi: (rawTuLuan.danhSachCauHoi || []).map((eq, eqIdx) => {
            const eqItem = {
              id: eq.id || (eqIdx + 1),
              noiDung: eq.noiDung,
              diem: eq.diem !== undefined ? eq.diem : 1,
              hinhAnh: eq.hinhAnh || ""
            };
            if (daLam && choXemLaiBai) {
              eqItem.dapAn = eq.dapAn || eq.dapAnDung || "";
              eqItem.dapAnDung = eq.dapAn || eq.dapAnDung || "";
            }
            return eqItem;
          })
        };

        const essayList = (safeTuLuan.danhSachCauHoi && Array.isArray(safeTuLuan.danhSachCauHoi)) ? safeTuLuan.danhSachCauHoi : [];
        const soCauTuLuan = essayList.length > 0 ? essayList.length : (safeTuLuan.noiDung && String(safeTuLuan.noiDung).trim().length > 0 ? 1 : 0);
        const hasTuLuan = !!(safeTuLuan.noiDung || safeTuLuan.linkForm || essayList.length > 0);

        const rawGV = String(row[2] || "").trim();
        const rawGVKey = rawGV.toLowerCase();
        let hoTenGV = duLieuDeParsed.hoTenGV || duLieuDeParsed.tenGV || "";
        if (!hoTenGV || /^0?\d{8,11}$/.test(hoTenGV) || /^GV\d+$/i.test(hoTenGV)) {
          hoTenGV = teacherNameMap[rawGVKey] || teacherNameMap[rawGVKey.replace(/^0+/, "")] || teacherNameMap["0" + rawGVKey.replace(/^0+/, "")] || "";
        }
        if (!hoTenGV) {
          hoTenGV = rawGV;
        }

        availableExams.push({
          maDe: maDe,
          tenKyThi: String(row[1]),
          usernameGV: rawGV,
          hoTenGV: hoTenGV,
          tenGV: hoTenGV,
          lopChoPhep: String(row[3]),
          thoiGian: Number(row[4]) || 45,
          trangThai: trangThai,
          soCauHoi: safeQuestions.length,
          soCauTuLuan: soCauTuLuan,
          hasTuLuan: hasTuLuan,
          cauHoi: safeQuestions,
          cheDoThi: cheDoThi,
          choXemLaiBai: choXemLaiBai,
          choXemDiem: choXemDiem,
          cauHinhDiemDungSai: duLieuDeParsed.cauHinhDiemDungSai || "bo_gddt",
          soLanViPhamChoPhep: (cheDoThi === "chinh_thuc" ? (Number(duLieuDeParsed.soLanViPhamChoPhep) || 5) : 0),
          tuLuan: safeTuLuan,
          daLam: daLam,
          diemCu: submittedInfo ? submittedInfo.diemTong : null,
          diemTN: submittedInfo ? submittedInfo.diemTN : null,
          diemTL: submittedInfo ? submittedInfo.diemTL : null,
          tongDiem: submittedInfo ? submittedInfo.tongDiem : null,
          soCauDungSaiCu: submittedInfo ? submittedInfo.soCauDungSai : null,
          thoiGianNopCu: submittedInfo ? submittedInfo.thoiGianNop : null,
          chiTietKetQua: (daLam && choXemLaiBai && submittedInfo) ? (submittedInfo.chiTietKetQua || []) : [],
          baiLamTuLuan: (daLam && choXemLaiBai && submittedInfo) ? (submittedInfo.baiLamTuLuan || []) : []
        });
      }
    }
  }

  return createJsonResponse({
    success: true,
    exams: availableExams
  });
}

/**
 * Lấy chi tiết bài làm đã nộp của học sinh (đáp án đã chọn, đúng/sai từng câu, bài tự luận)
 */
function handleGetStudentSubmissionDetail(payload) {
  const ss = getSpreadsheet();
  const usernameHS = String(payload.usernameHS || "").trim();
  const maDe = String(payload.maDe || "").trim();

  if (!usernameHS || !maDe) {
    return createJsonResponse({ success: false, message: "Thiếu mã học sinh hoặc mã đề thi!" });
  }

  const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  if (!sheetKetQua) {
    return createJsonResponse({ success: false, message: "Không tìm thấy sheet DATA_KETQUA!" });
  }

  ensureKetQuaSheetColumns(sheetKetQua);
  const colMap = getKetQuaColMap(sheetKetQua);
  const kqData = sheetKetQua.getDataRange().getValues();

  let foundRow = null;
  // Tìm từ dòng cuối cùng lên trên để lấy kết quả nộp mới nhất
  for (let r = kqData.length - 1; r >= 1; r--) {
    const rHs = String(kqData[r][colMap.colHS] || "").trim();
    const rMaDe = String(kqData[r][colMap.colMaDe] || "").trim();
    if (rMaDe === maDe && isSameStudentAccount(rHs, usernameHS)) {
      foundRow = kqData[r];
      break;
    }
  }

  if (!foundRow) {
    return createJsonResponse({ success: false, message: "Chưa tìm thấy bài thi đã nộp của học sinh!" });
  }

  let chiTietParsed = [];
  let baiLamTuLuan = [];
  let numDiemTLN = null;
  if (colMap.colDiemTLN !== -1) {
    const rawTLN = foundRow[colMap.colDiemTLN];
    if (rawTLN !== "" && rawTLN !== null && rawTLN !== undefined) {
      const parsedTLN = parseFloat(String(rawTLN).replace(",", "."));
      if (!isNaN(parsedTLN)) numDiemTLN = Math.round(parsedTLN * 100) / 100;
    }
  }
  if (colMap.colChiTiet !== -1 && foundRow[colMap.colChiTiet]) {
    try {
      const rawDetail = JSON.parse(foundRow[colMap.colChiTiet]);
      if (rawDetail && typeof rawDetail === "object" && !Array.isArray(rawDetail)) {
        chiTietParsed = rawDetail.tracNghiem || [];
        baiLamTuLuan = rawDetail.tuLuan || [];
        if (numDiemTLN === null && rawDetail.diemTLN !== undefined && rawDetail.diemTLN !== null && rawDetail.diemTLN !== "") {
          const pTLN = parseFloat(String(rawDetail.diemTLN).replace(",", "."));
          if (!isNaN(pTLN)) numDiemTLN = Math.round(pTLN * 100) / 100;
        }
      } else if (Array.isArray(rawDetail)) {
        chiTietParsed = rawDetail;
      }
    } catch (eDetail) {
      chiTietParsed = [];
      baiLamTuLuan = [];
    }
  }

  const rawDiemTN = foundRow[colMap.colDiemTN];
  let numDiemTN = null;
  if (rawDiemTN !== "" && rawDiemTN !== null && rawDiemTN !== undefined) {
    const parsedTN = parseFloat(String(rawDiemTN).replace(",", "."));
    if (!isNaN(parsedTN)) numDiemTN = Math.round(parsedTN * 100) / 100;
  }

  let numDiemTL = null;
  if (colMap.colDiemTL !== -1) {
    const rawTL = foundRow[colMap.colDiemTL];
    if (rawTL !== "" && rawTL !== null && rawTL !== undefined) {
      const parsedTL = parseFloat(String(rawTL).replace(",", "."));
      if (!isNaN(parsedTL)) numDiemTL = Math.round(parsedTL * 100) / 100;
    }
  }

  let numTongDiem = null;
  if (colMap.colTongDiem !== -1) {
    const rawTD = foundRow[colMap.colTongDiem];
    if (rawTD !== "" && rawTD !== null && rawTD !== undefined) {
      const parsedTD = parseFloat(String(rawTD).replace(",", "."));
      if (!isNaN(parsedTD)) numTongDiem = Math.round(parsedTD * 100) / 100;
    }
  }
  if (numTongDiem === null) {
    if ((numDiemTL !== null || numDiemTLN !== null) && numDiemTN !== null) {
      numTongDiem = Math.round((numDiemTN + (numDiemTL || 0) + (numDiemTLN || 0)) * 100) / 100;
    } else if (numDiemTN !== null) {
      numTongDiem = numDiemTN;
    }
  }

  return createJsonResponse({
    success: true,
    maDe: maDe,
    usernameHS: usernameHS,
    diemTong: numTongDiem !== null ? numTongDiem : numDiemTN,
    tongDiem: numTongDiem !== null ? numTongDiem : numDiemTN,
    diemTracNghiem: numDiemTN !== null ? numDiemTN : 0,
    diemTN: numDiemTN !== null ? numDiemTN : 0,
    diemTuLuan: numDiemTL,
    diemTL: numDiemTL,
    diemTLN: numDiemTLN,
    soCauDungSai: String(foundRow[colMap.colSoCau] || ""),
    thoiGianNop: formatDateValue(foundRow[colMap.colThoiGianNop]),
    chiTietKetQua: chiTietParsed,
    baiLamTuLuan: baiLamTuLuan
  });
}

/**
 * Chuẩn hóa và so sánh đáp án Trả lời ngắn (hỗ trợ nhiều đáp án cách bởi '|', không phân biệt hoa thường, dấu phẩy/chấm thập phân)
 */
function isShortAnswerMatch(userAns, expectedAns) {
  const actualRaw = String(userAns || "").trim();
  const expectedRaw = String(expectedAns || "").trim();
  if (!actualRaw || !expectedRaw) return false;

  const normText = function(str) { return String(str || "").trim().replace(/\s+/g, " ").toLowerCase(); };
  const normFormula = function(str) { return normText(str).replace(/\s*([():,;+\-*/=])\s*/g, "$1"); };
  const parseNum = function(str) {
    const cleaned = String(str || "").trim().replace(/\s+/g, "").replace(",", ".");
    if (!/^[-+]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return isFinite(n) ? n : null;
  };

  const actualText = normText(actualRaw);
  const actualFormula = normFormula(actualRaw);
  const actualNum = parseNum(actualRaw);

  const candidates = expectedRaw.split(/\s*\|\s*|\r?\n/);
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i].trim();
    if (!cand) continue;
    if (normText(cand) === actualText) return true;
    if (normFormula(cand) === actualFormula) return true;
    const candNum = parseNum(cand);
    if (actualNum !== null && candNum !== null && Math.abs(actualNum - candNum) < 1e-9) return true;
  }
  return false;
}

function buildSafeKetQuaDetailJson(detailObj) {
  const MAX_CELL_CHARS = 48000;
  const stripBase64Images = (val) => {
    if (typeof val !== "string") return val;
    if (/^data:image\//i.test(val) && val.length > 500) return "";
    return val.replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{200,}/g, "[image]");
  };

  const cloned = {
    tracNghiem: Array.isArray(detailObj && detailObj.tracNghiem)
      ? detailObj.tracNghiem.map(item => {
          const copy = Object.assign({}, item);
          if (copy.traLoi !== undefined) copy.traLoi = stripBase64Images(String(copy.traLoi));
          if (copy.dapAnDung !== undefined) copy.dapAnDung = stripBase64Images(String(copy.dapAnDung));
          if (Array.isArray(copy.chiTietY)) {
            copy.chiTietY = copy.chiTietY.map(y => Object.assign({}, y));
          }
          return copy;
        })
      : [],
    tuLuan: Array.isArray(detailObj && detailObj.tuLuan)
      ? detailObj.tuLuan.map(item => {
          const hasImg = !!(item && item.hinhAnh);
          const copy = Object.assign({}, item);
          if (typeof copy.hinhAnh === "string" && (copy.hinhAnh.length > 500 || /^data:image\//i.test(copy.hinhAnh))) {
            copy.hinhAnh = "";
          }
          if (hasImg) copy.hasImage = true;
          if (copy.noiDung !== undefined) copy.noiDung = stripBase64Images(String(copy.noiDung));
          if (copy.baiLam !== undefined) copy.baiLam = stripBase64Images(String(copy.baiLam));
          if (copy.dapAn !== undefined) copy.dapAn = stripBase64Images(String(copy.dapAn));
          return copy;
        })
      : []
  };
  if (detailObj && detailObj.viPham) cloned.viPham = detailObj.viPham;
  if (detailObj && detailObj.diemTLN !== undefined) cloned.diemTLN = detailObj.diemTLN;

  let json = JSON.stringify(cloned);
  if (json.length <= MAX_CELL_CHARS) return json;

  cloned.tuLuan.forEach(item => {
    if (typeof item.noiDung === "string" && item.noiDung.length > 200) {
      item.noiDung = item.noiDung.substring(0, 200) + "...";
    }
    if (typeof item.dapAn === "string" && item.dapAn.length > 200) {
      item.dapAn = item.dapAn.substring(0, 200) + "...";
    }
  });
  cloned.tracNghiem.forEach(item => {
    if (typeof item.dapAnDung === "string" && item.dapAnDung.length > 200) {
      item.dapAnDung = item.dapAnDung.substring(0, 200) + "...";
    }
  });
  json = JSON.stringify(cloned);
  if (json.length <= MAX_CELL_CHARS) return json;

  cloned.tuLuan.forEach(item => {
    delete item.noiDung;
    delete item.dapAn;
  });
  json = JSON.stringify(cloned);
  if (json.length <= MAX_CELL_CHARS) return json;

  const perEssayBudget = cloned.tuLuan.length > 0
    ? Math.max(500, Math.floor((MAX_CELL_CHARS - 8000) / cloned.tuLuan.length))
    : 2000;
  cloned.tuLuan.forEach(item => {
    if (typeof item.baiLam === "string" && item.baiLam.length > perEssayBudget) {
      item.baiLam = item.baiLam.substring(0, perEssayBudget) + "... [đã rút gọn]";
    }
  });
  cloned.tracNghiem.forEach(item => {
    if (typeof item.traLoi === "string" && item.traLoi.length > 1000) {
      item.traLoi = item.traLoi.substring(0, 1000) + "...";
    }
  });
  json = JSON.stringify(cloned);
  if (json.length <= MAX_CELL_CHARS) return json;

  cloned.tuLuan = cloned.tuLuan.map(item => ({
    id: item.id,
    diem: item.diem,
    baiLam: typeof item.baiLam === "string" ? item.baiLam.substring(0, 200) : ""
  }));
  json = JSON.stringify(cloned);
  if (json.length <= MAX_CELL_CHARS) return json;

  return JSON.stringify({
    tracNghiem: cloned.tracNghiem.map(it => ({
      qId: it.qId,
      loai: it.loai,
      traLoi: typeof it.traLoi === "string" ? it.traLoi.substring(0, 80) : it.traLoi,
      dung: it.dung,
      diemDat: it.diemDat,
      diemToiDa: it.diemToiDa
    })),
    tuLuan: [],
    viPham: cloned.viPham || null,
    diemTLN: cloned.diemTLN,
    truncated: true
  });
}

function handleSubmitExam(payload) {
  const ss = getSpreadsheet();
  const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
  const sheetDeThi = ss.getSheetByName(SHEETS.DETHI);

  if (!sheetKetQua || !sheetDeThi) {
    return createJsonResponse({ success: false, message: "Lỗi cơ sở dữ liệu sheets chưa được khởi tạo!" });
  }

  const maDe = String(payload.maDe || "").trim();
  const usernameHS = String(payload.usernameHS || "").trim();
  const lop = formatClassValue(payload.lop || "").trim();
  const hoTen = String(payload.hoTen || "").trim();
  const ngaySinh = formatBirthDateValue(payload.ngaySinh || "");
  const gioiTinh = String(payload.gioiTinh || "").trim();
  const truong = String(payload.truong || "").trim();
  const thoiGianVaoThi = String(payload.thoiGianVaoThi || "").trim();
  const thoiGianNop = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss");

  // 1. Tìm đề thi gốc để lấy đáp án chuẩn đối chiếu (Server-side verification)
  ensureDeThiSheetColumns(sheetDeThi);
  const cols = getDeThiColumnIndexes(sheetDeThi);
  const dataDe = sheetDeThi.getDataRange().getValues();
  let originalExamData = null;
  let usernameGV = "";

  for (let i = 1; i < dataDe.length; i++) {
    if (String(dataDe[i][0]).trim() === maDe) {
      usernameGV = String(dataDe[i][2]).trim();
      // Đọc toàn bộ chuỗi JSON hoàn chỉnh (tự động nối các cột chunk J, K, L... nếu vượt quá 45,000 ký tự)
      let rawJson = readFullExamJson(dataDe[i], cols.jsonCol);
      if (!rawJson) {
        for (let c = dataDe[i].length - 1; c >= 6; c--) {
          const valStr = String(dataDe[i][c] || "").trim();
          if (valStr.startsWith("{") && valStr.endsWith("}")) {
            rawJson = dataDe[i][c];
            break;
          }
        }
      }
      if (!rawJson) rawJson = dataDe[i][dataDe[i].length - 1];
      try {
        originalExamData = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
      } catch (e) {
        Logger.log("Lỗi parse JSON đề thi gốc maDe=" + maDe + ": " + e.toString());
        originalExamData = null;
      }
      break;
    }
  }

  // Dự phòng nâng cao: Nếu chuỗi JSON bị chia nhiều cột khiến cols.jsonCol bị lệch
  if (!originalExamData || !originalExamData.cauHoi) {
    for (let i = 1; i < dataDe.length; i++) {
      if (String(dataDe[i][0]).trim() === maDe) {
        let merged = "";
        let foundStart = false;
        for (let c = 6; c < dataDe[i].length; c++) {
          const sVal = String(dataDe[i][c] || "");
          if (!foundStart && sVal.trim().startsWith("{")) {
            foundStart = true;
          }
          if (foundStart) {
            merged += sVal;
          }
        }
        if (merged) {
          try {
            originalExamData = JSON.parse(merged);
          } catch (eMerge) {
            Logger.log("Lỗi parse merged JSON maDe=" + maDe + ": " + eMerge.toString());
          }
        }
        break;
      }
    }
  }

  // Dự phòng: Nếu payload gửi kèm duLieuDeGoc từ client khi nộp bài
  if ((!originalExamData || !originalExamData.cauHoi) && payload.duLieuDeGoc && payload.duLieuDeGoc.cauHoi) {
    originalExamData = payload.duLieuDeGoc;
  }

  if (!originalExamData || !originalExamData.cauHoi) {
    return createJsonResponse({ success: false, message: "Không tìm thấy dữ liệu đề thi gốc để chấm điểm!" });
  }

  // 2. Chấm điểm Trắc nghiệm theo quy tắc:
  // - Trắc nghiệm 4 lựa chọn: Đúng = trọn điểm câu
  // - Trắc nghiệm Đúng/Sai nhiều ý: Đúng 1 ý = 10%, Đúng 2 ý = 25%, Đúng 3 ý = 50%, Đúng 4 ý = 100%
  const studentAnswers = payload.cauTraLoi || {};
  const questions = originalExamData.cauHoi;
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

    const userAns = studentAnswers[qId];

    if (q.loaiCauHoi === "true_false") {
      // Đúng/Sai nhiều ý (a, b, c, d)
      let correctSubCount = 0;
      const subItems = q.y || [];
      const subItemResults = [];

      subItems.forEach((sub) => {
        const expected = parseBooleanVal(sub.dung);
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

      // Quy tắc tính tỉ lệ điểm Đúng/Sai (1. Thang điểm Bộ GD&ĐT 10%-25%-50%-100%, 2. Chia đều điểm cho các ý):
      const scoringMethod = originalExamData.cauHinhDiemDungSai || originalExamData.cheDoDiemDungSai || "bo_gddt";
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
      // Câu trả lời ngắn (hỗ trợ tự động chấm hoặc GV chấm thủ công)
      const isManualSA = q.cheDoCham === "thu_cong";
      if (isManualSA) {
        manualPendingCount++;
        detailedResults.push({
          qId: qId,
          loai: "short_answer",
          cheDoCham: "thu_cong",
          choChamThuCong: true,
          traLoi: (userAns && String(userAns).trim()) ? String(userAns).trim() : "Chưa trả lời",
          dapAnDung: q.dapAnDung || "",
          dung: null,
          diemDat: 0,
          diemToiDa: qPoints
        });
      } else {
        const isCorrect = isShortAnswerMatch(userAns, q.dapAnDung);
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
          dapAnDung: q.dapAnDung || "",
          dung: isCorrect,
          diemDat: earnedPoints,
          diemToiDa: qPoints
        });
      }

    } else {
      // Trắc nghiệm 4 lựa chọn thông thường
      const isCorrect = userAns && String(userAns).toUpperCase() === String(q.dapAnDung).toUpperCase();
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

  // Tính điểm phần trắc nghiệm chuẩn xác (Ví dụ 5.6/7)
  const diemTracNghiem = Math.round(totalScore * 100) / 100;
  const tongDiemTracNghiem = Math.round(maxPossibleScore * 100) / 100;
  const soCauDungSaiText = manualPendingCount > 0
    ? `${correctCount}/${questions.length} câu đúng (${manualPendingCount} câu chờ GV chấm)`
    : `${correctCount}/${questions.length} câu đúng (${incorrectCount} câu chưa chuẩn)`;

  // 3. XỬ LÝ PHẦN TỰ LUẬN (GHI VÀO DATA_TULUAN VÀ ĐÓNG GÓI)
  const studentEssayAnswers = payload.baiLamTuLuan || {};
  const examTuLuan = originalExamData.tuLuan || {};
  const essayQuestions = (examTuLuan.danhSachCauHoi && examTuLuan.danhSachCauHoi.length > 0)
    ? examTuLuan.danhSachCauHoi
    : [];

  let essayCount = essayQuestions.length;
  if (essayCount === 0) {
    if (examTuLuan.noiDung && String(examTuLuan.noiDung).trim().length > 0) {
      essayCount = 1;
    } else {
      essayCount = Object.keys(studentEssayAnswers).length;
    }
  }

  const choXemLaiBai = (originalExamData.choXemLaiBai !== false);
  const essayDetailsForStudent = [];

  // Tra cứu xem học sinh này đã từng nộp bài thi này trong DATA_KETQUA chưa
  let existingKqRowIndex = -1;
  const kqData = sheetKetQua.getDataRange().getValues();
  for (let r = 1; r < kqData.length; r++) {
    const rHs = String(kqData[r][0] !== null && kqData[r][0] !== undefined ? kqData[r][0] : "").trim();
    const rMaDe = String(kqData[r][7] || "").trim();
    if (isSameStudentAccount(rHs, usernameHS) && rMaDe === maDe) {
      existingKqRowIndex = r;
      if (!choXemLaiBai) {
        break; // Với bài thi chính thức, lấy ngay kết quả đầu tiên đã ghi nhận
      }
      // Với bài ôn tập, tiếp tục quét đến cuối để cập nhật đúng lượt nộp bài gần nhất
    }
  }

  // QUY TẮC 1: ĐỐI VỚI THI / KIỂM TRA CHÍNH THỨC (Khóa xem bài)
  // Nếu học sinh đã có kết quả trong DATA_KETQUA (do mạng chậm/bấm nộp lại),
  // trả về thành công kèm đúng điểm số đã ghi nhận để học sinh thấy màn hình kết quả!
  if (!choXemLaiBai && existingKqRowIndex !== -1) {
    const existingRow = kqData[existingKqRowIndex];
    let parsedDetail = {};
    try {
      parsedDetail = JSON.parse(existingRow[12] || "{}");
    } catch (e) {}

    const choXemDiem = (originalExamData.choXemDiem !== false);

    return createJsonResponse({
      success: true,
      daLamRoi: true,
      daGhiNhan: true,
      message: "Bài thi của bạn đã được hệ thống ghi nhận thành công trước đó!",
      diemTong: existingRow[9],
      diemTracNghiem: existingRow[9],
      tongDiemTracNghiem: tongDiemTracNghiem,
      soCauDung: correctCount,
      tongSoCau: questions.length,
      soCauDungSai: String(existingRow[10] || soCauDungSaiText),
      thoiGianNop: existingRow[11] || thoiGianNop,
      choXemLaiBai: false,
      choXemDiem: choXemDiem,
      chiTietKetQua: [],
      baiLamTuLuan: (parsedDetail && parsedDetail.tuLuan) ? parsedDetail.tuLuan : essayDetailsForStudent,
      danhSachCauHoiTuLuan: [],
      linkTuLuan: (originalExamData.tuLuan && originalExamData.tuLuan.linkForm) ? originalExamData.tuLuan.linkForm : ""
    });
  }

  if (essayCount > 0) {
    try {
      const sheetTuLuan = ensureTuLuanSheet(ss, essayCount);
      const rowTuLuan = [
        usernameHS,
        lop,
        hoTen,
        ngaySinh,
        gioiTinh,
        truong,
        thoiGianVaoThi || thoiGianNop,
        maDe,
        originalExamData.tenKyThi || "",
        thoiGianNop
      ];

      for (let qNum = 1; qNum <= essayCount; qNum++) {
        let ansText = "";
        if (studentEssayAnswers[qNum] !== undefined && studentEssayAnswers[qNum] !== null) {
          ansText = String(studentEssayAnswers[qNum]).trim();
        } else if (studentEssayAnswers[String(qNum)] !== undefined && studentEssayAnswers[String(qNum)] !== null) {
          ansText = String(studentEssayAnswers[String(qNum)]).trim();
        } else if (studentEssayAnswers[`cau_${qNum}`] !== undefined) {
          ansText = String(studentEssayAnswers[`cau_${qNum}`]).trim();
        }

        rowTuLuan.push(ansText.length > 48000 ? ansText.substring(0, 48000) : ansText);

        const qObj = essayQuestions[qNum - 1] || {};
        const essayAnsKey = (qObj.dapAn || qObj.dapAnDung || "");

        essayDetailsForStudent.push({
          id: qNum,
          noiDung: qObj.noiDung || (qNum === 1 && examTuLuan.noiDung ? examTuLuan.noiDung : `Câu hỏi tự luận ${qNum}`),
          diem: qObj.diem !== undefined ? qObj.diem : 0,
          hinhAnh: qObj.hinhAnh || "",
          baiLam: ansText,
          dapAn: choXemLaiBai ? essayAnsKey : ""
        });
      }

      // Thêm 2 cột cuối: Điểm Tự Luận (GV chấm), Nhận xét của GV (để trống cho GV chấm)
      rowTuLuan.push("", "");
      sheetTuLuan.appendRow(rowTuLuan);
    } catch (tuLuanErr) {
      Logger.log("Lỗi ghi DATA_TULUAN: " + tuLuanErr.toString());
    }
  }

  // 4. Ghi vào DATA_KETQUA
  ensureKetQuaSheetColumns(sheetKetQua);
  const colMap = getKetQuaColMap(sheetKetQua);

  const fullDetailObject = {
    tracNghiem: detailedResults,
    tuLuan: essayDetailsForStudent
  };

  if (choXemLaiBai && existingKqRowIndex !== -1) {
    const targetRow = existingKqRowIndex + 1;
    sheetKetQua.getRange(targetRow, colMap.colDangNhap + 1).setValue(thoiGianVaoThi || thoiGianNop);
    sheetKetQua.getRange(targetRow, colMap.colMaDe + 1).setValue(maDe);
    sheetKetQua.getRange(targetRow, colMap.colGV + 1).setValue(usernameGV);
    sheetKetQua.getRange(targetRow, colMap.colDiemTN + 1).setValue(diemTracNghiem);

    let oldTL = "";
    if (colMap.colDiemTL !== -1) {
      oldTL = sheetKetQua.getRange(targetRow, colMap.colDiemTL + 1).getValue();
    }
    let oldTLN = "";
    if (colMap.colDiemTLN !== -1) {
      oldTLN = sheetKetQua.getRange(targetRow, colMap.colDiemTLN + 1).getValue();
    }
    if ((oldTLN === "" || oldTLN === null) && colMap.colChiTiet !== -1) {
      try {
        const oldDetStr = sheetKetQua.getRange(targetRow, colMap.colChiTiet + 1).getValue();
        if (oldDetStr) {
          const oldDet = JSON.parse(oldDetStr);
          if (oldDet && !Array.isArray(oldDet) && oldDet.diemTLN !== undefined && oldDet.diemTLN !== null && oldDet.diemTLN !== "") {
            oldTLN = oldDet.diemTLN;
          }
        }
      } catch (eOldTLN) {}
    }
    let updatedTong = diemTracNghiem;
    const sumTL = (oldTL !== "" && oldTL !== null && !isNaN(parseFloat(oldTL))) ? parseFloat(oldTL) : 0;
    const sumTLN = (oldTLN !== "" && oldTLN !== null && !isNaN(parseFloat(oldTLN))) ? parseFloat(oldTLN) : 0;
    if (sumTL !== 0 || sumTLN !== 0) {
      updatedTong = Math.round((diemTracNghiem + sumTL + sumTLN) * 100) / 100;
    }
    if (oldTLN !== "" && oldTLN !== null && !isNaN(parseFloat(oldTLN))) {
      fullDetailObject.diemTLN = Math.round(parseFloat(oldTLN) * 100) / 100;
    }
    if (colMap.colTongDiem !== -1) {
      sheetKetQua.getRange(targetRow, colMap.colTongDiem + 1).setValue(updatedTong);
    }

    sheetKetQua.getRange(targetRow, colMap.colSoCau + 1).setValue(soCauDungSaiText);
    sheetKetQua.getRange(targetRow, colMap.colThoiGianNop + 1).setValue(thoiGianNop);
    sheetKetQua.getRange(targetRow, colMap.colChiTiet + 1).setValue(buildSafeKetQuaDetailJson(fullDetailObject));
  } else {
    sheetKetQua.appendRow([
      usernameHS,
      lop.includes("/") ? "'" + lop : lop,
      hoTen,
      ngaySinh,
      gioiTinh,
      truong,
      thoiGianVaoThi || thoiGianNop,
      maDe,
      usernameGV,
      diemTracNghiem,
      "", // Điểm tự luận (chờ GV chấm)
      diemTracNghiem, // Tổng điểm tạm thời (bằng điểm TN)
      soCauDungSaiText,
      thoiGianNop,
      buildSafeKetQuaDetailJson(fullDetailObject)
    ]);
  }

  SpreadsheetApp.flush();

  const choXemDiem = (originalExamData.choXemDiem !== false);
  const cheDoThi = originalExamData.cheDoThi || (choXemLaiBai === false ? "chinh_thuc" : "on_tap");
  const isChinhThuc = (cheDoThi === "chinh_thuc");

  return createJsonResponse({
    success: true,
    message: "Nộp bài thành công!",
    diemTong: diemTracNghiem,
    diemTracNghiem: diemTracNghiem,
    tongDiemTracNghiem: tongDiemTracNghiem,
    soCauDung: correctCount,
    tongSoCau: questions.length,
    soCauDungSai: soCauDungSaiText,
    thoiGianNop: thoiGianNop,
    cheDoThi: cheDoThi,
    choXemLaiBai: isChinhThuc ? false : choXemLaiBai,
    choXemDiem: choXemDiem,
    chiTietKetQua: isChinhThuc ? [] : (choXemLaiBai ? detailedResults : []),
    baiLamTuLuan: isChinhThuc ? [] : essayDetailsForStudent,
    danhSachCauHoiTuLuan: isChinhThuc ? [] : (choXemLaiBai ? essayQuestions : []),
    linkTuLuan: (originalExamData.tuLuan && originalExamData.tuLuan.linkForm) ? originalExamData.tuLuan.linkForm : ""
  });
}

/**
 * Format ngày sinh chuẩn dd/MM/yyyy (loại bỏ hoàn toàn phần giờ 00:00:00)
 */
function formatBirthDateValue(val) {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "dd/MM/yyyy");
  }
  var s = String(val).trim();
  if (s.indexOf(" ") !== -1) {
    s = s.split(" ")[0].trim();
  }
  if (s.indexOf("T") !== -1) {
    s = s.split("T")[0].trim();
  }
  return s;
}

/**
 * Tự động dò tìm chính xác index các cột của Sheet DATA_HOCSINH linh hoạt
 * Hỗ trợ nhận diện thông minh ngay cả khi giáo viên chèn thêm cột STT ở cột A hoặc thay đổi vị trí cột
 */
/**
 * Hàm lấy bản đồ các cột trong Sheet DATA_GIAOVIEN
 * Nhận diện tự động cột Tài khoản, Mật khẩu, Họ tên, Lớp giảng dạy, Trường
 */
function getGiaoVienColMap(sheetGV) {
  const map = {
    colUser: 0,
    colPass: 1,
    colName: 2,
    colRole: 3,
    colSubject: 4,
    colClass: 5,
    colSchool: 6
  };
  try {
    if (!sheetGV) return map;
    const lastCol = Math.max(sheetGV.getLastColumn(), 5);
    const headers = sheetGV.getRange(1, 1, 1, Math.min(lastCol, 20)).getValues()[0];
    let foundRole = false;
    let foundSubject = false;

    for (let c = 0; c < headers.length; c++) {
      const h = String(headers[c] || "").trim().toLowerCase();
      if (!h) continue;
      if (h.includes("quyền") || h.includes("quyen") || h === "role" || h.includes("chức vụ")) {
        map.colRole = c;
        foundRole = true;
      } else if (h.includes("môn") || h.includes("mon") || h.includes("subject") || h.includes("bộ môn")) {
        map.colSubject = c;
        foundSubject = true;
      } else if (h.includes("tài khoản") || h.includes("mã gv") || h.includes("username") || h === "tk gv") {
        map.colUser = c;
      } else if (h.includes("mật khẩu") || h.includes("password") || h === "pass" || h === "mk") {
        map.colPass = c;
      } else if (h.includes("họ tên") || h.includes("tên gv") || h.includes("hoten")) {
        map.colName = c;
      } else if (h.includes("lớp") || h.includes("lop")) {
        map.colClass = c;
      } else if (h.includes("trường") || h.includes("truong") || h.includes("đơn vị")) {
        map.colSchool = c;
      }
    }

    // Tương thích ngược nếu chưa có cột Môn dạy hoặc Quyền
    if (!foundSubject) {
      map.colSubject = -1;
      if (!foundRole) {
        map.colRole = -1;
        map.colClass = 3;
        map.colSchool = 4;
      } else {
        map.colClass = 4;
        map.colSchool = 5;
      }
    }
  } catch (e) {
    Logger.log("Lỗi getGiaoVienColMap: " + e.toString());
  }
  return map;
}

function getHocSinhColMap(sheetHS) {
  const map = {
    colUser: 0,
    colPass: 1,
    colClass: 2,
    colName: 3,
    colDob: 4,
    colGender: 5,
    colSchool: 6
  };
  try {
    if (!sheetHS) return map;
    const lastCol = Math.max(sheetHS.getLastColumn(), 7);
    const headers = sheetHS.getRange(1, 1, 1, Math.max(lastCol, 12)).getValues()[0];

    let foundUser = -1;
    let foundPass = -1;
    let foundClass = -1;
    let foundName = -1;
    let foundDob = -1;
    let foundGender = -1;
    let foundSchool = -1;
    let hasSttCol = false;

    for (let c = 0; c < headers.length; c++) {
      const h = String(headers[c] || "").trim().toLowerCase();
      if (!h) continue;

      if (h === "stt" || h === "số tt" || h === "số thứ tự" || h.startsWith("stt")) {
        hasSttCol = true;
      } else if (h.includes("tài khoản") || h.includes("mã hs") || h.includes("mã học sinh") || h.includes("username") || h.includes("tên đăng nhập") || h === "tk hs" || h === "mã sinh viên") {
        foundUser = c;
      } else if (h.includes("mật khẩu") || h.includes("password") || h === "pass" || h.includes("mk")) {
        foundPass = c;
      } else if (h.includes("lớp") || h === "class" || h.includes("lop")) {
        foundClass = c;
      } else if (h.includes("họ tên") || h.includes("họ và tên") || h.includes("tên hs") || h.includes("học sinh") || h.includes("hoten") || h === "họ tên học sinh") {
        foundName = c;
      } else if (h.includes("ngày sinh") || h.includes("năm sinh") || h === "dob" || h.includes("ngaysinh") || h.includes("sinh nhật")) {
        foundDob = c;
      } else if (h.includes("giới tính") || h === "phái" || h === "gender" || h.includes("gioitinh") || h === "nam/nữ") {
        foundGender = c;
      } else if (h.includes("trường") || h === "school" || h.includes("truong") || h.includes("đơn vị")) {
        foundSchool = c;
      }
    }

    if (foundUser !== -1) map.colUser = foundUser;
    if (foundPass !== -1) map.colPass = foundPass;
    if (foundClass !== -1) map.colClass = foundClass;
    if (foundName !== -1) map.colName = foundName;
    if (foundDob !== -1) map.colDob = foundDob;
    if (foundGender !== -1) map.colGender = foundGender;
    if (foundSchool !== -1) map.colSchool = foundSchool;

    // Nếu không tìm thấy header rõ ràng nhưng phát hiện cột A là STT (hasSttCol = true hoặc hàng 1 ô A1 là 'STT'):
    if (foundUser === -1 && (hasSttCol || String(headers[0] || "").trim().toUpperCase() === "STT")) {
      map.colUser = 1;
      map.colPass = 2;
      map.colClass = 3;
      map.colName = 4;
      map.colDob = 5;
      map.colGender = 6;
      map.colSchool = 7;
    }
  } catch (e) {
    Logger.log("Lỗi getHocSinhColMap: " + e.toString());
  }
  return map;
}

/**
 * Format tên lớp chuẩn hóa (Xử lý triệt để lỗi Google Sheets tự chuyển các lớp có dấu "/" như 8/3, 8/4, 9/2, 9/3 thành Ngày tháng Date)
 */
function formatClassValue(val) {
  if (val === null || val === undefined || val === "") return "";
  
  // 1. Trường hợp Google Sheets trả về Date object
  if (val instanceof Date && !isNaN(val.getTime())) {
    var d = val.getDate();
    var m = val.getMonth() + 1;
    // Khối 6..12: nếu d là khối và m là số lớp
    if (d >= 6 && d <= 12 && m >= 1 && m <= 15) {
      return d + "/" + m;
    }
    // Nếu m là khối và d là số lớp
    if (m >= 6 && m <= 12 && d >= 1 && d <= 15) {
      return m + "/" + d;
    }
    // Khối tiểu học 1..5
    if (d >= 1 && d <= 5 && m >= 1 && m <= 15) {
      return d + "/" + m;
    }
    return d + "/" + m;
  }

  var s = String(val).trim();
  if (s.startsWith("'")) {
    s = s.substring(1).trim();
  }

  // 2. Chuỗi Date tiếng Anh (VD: "Sun Mar 08 2026 ...", "Mon Feb 09 2026 ...")
  if (s.indexOf("GMT") !== -1 || /^[A-Za-z]{3}\s+[A-Za-z]{3}\s+\d{1,2}/.test(s)) {
    var parsedDate = new Date(s);
    if (!isNaN(parsedDate.getTime())) {
      var pd = parsedDate.getDate();
      var pm = parsedDate.getMonth() + 1;
      if (pd >= 6 && pd <= 12 && pm >= 1 && pm <= 15) return pd + "/" + pm;
      if (pm >= 6 && pm <= 12 && pd >= 1 && pd <= 15) return pm + "/" + pd;
      return pd + "/" + pm;
    }
  }

  // 3. Chuỗi chuẩn ISO (VD: "2026-02-09T00:00:00.000Z")
  if (s.indexOf("T") !== -1 && s.indexOf("-") !== -1) {
    var iso = new Date(s);
    if (!isNaN(iso.getTime())) {
      var id = iso.getDate();
      var im = iso.getMonth() + 1;
      if (id >= 6 && id <= 12 && im >= 1 && im <= 15) return id + "/" + im;
      if (im >= 6 && im <= 12 && id >= 1 && id <= 15) return im + "/" + id;
      return id + "/" + im;
    }
  }

  // 4. Chuỗi ngày tháng dạng "08/03/2026" hoặc "09/02/2026"
  var mDate = s.match(/^0?(\d{1,2})[-/]0?(\d{1,2})[-/]\d{4}$/);
  if (mDate) {
    var n1 = parseInt(mDate[1], 10);
    var n2 = parseInt(mDate[2], 10);
    if (n1 >= 6 && n1 <= 12 && n2 >= 1 && n2 <= 15) return n1 + "/" + n2;
    if (n2 >= 6 && n2 <= 12 && n1 >= 1 && n1 <= 15) return n2 + "/" + n1;
    return n1 + "/" + n2;
  }

  return s;
}

/**
 * Format ngày tháng tránh trả về định dạng Date thô của Google Sheets
 */
function formatDateValue(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss");
  }
  return String(val || "");
}

/**
 * Xuất phản hồi JSON chuẩn MIME Type và cho phép CORS
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Chuẩn hóa giá trị Boolean tránh lỗi kiểu dữ liệu chuỗi/số từ client hoặc Sheets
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




/**
 * Xóa một bản ghi kết quả bài làm của học sinh (ở cả DATA_KETQUA và DATA_TULUAN)
 * Payload: { action: "deleteStudentResult", usernameHS, maDe, thoiGianNop, usernameGV }
 */
function handleDeleteStudentResult(payload) {
  try {
    const requesterRole = String(payload.requesterRole || payload.quyen || "").trim().toLowerCase();
    if (requesterRole.includes("bgh") || payload.isBGH === true) {
      return createJsonResponse({
        success: false,
        message: "Tài khoản Ban Giám Hiệu chỉ có quyền xem dữ liệu, không được phép xóa kết quả thi!"
      });
    }

    const ss = getSpreadsheet();
    const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
    if (!sheetKetQua) {
      return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_KETQUA!" });
    }

    ensureKetQuaSheetColumns(sheetKetQua);
    const colMap = getKetQuaColMap(sheetKetQua);

    const usernameHS = String(payload.usernameHS || "").trim();
    const hoTenParam = String(payload.hoTen || "").trim().toLowerCase();
    const lopParam = String(payload.lop || "").trim().toUpperCase();
    const maDe = String(payload.maDe || "").trim();
    const thoiGianNop = String(payload.thoiGianNop || "").trim();
    const usernameGV = String(payload.usernameGV || "").trim().toLowerCase();
    const deleteAll = (payload.deleteAllForStudent === true || payload.deleteAllForStudent === "true" || payload.deleteAllForStudent === "1" || !thoiGianNop);

    if ((!usernameHS && !hoTenParam) || !maDe) {
      return createJsonResponse({ success: false, message: "Thiếu thông tin mã học sinh hoặc mã đề thi để xóa!" });
    }

    const dataKetQua = sheetKetQua.getDataRange().getValues();
    let deletedFromKetQua = false;
    const cleanGv = s => String(s || "").trim().toLowerCase().replace(/^0+/, "");

    const matchStudentInRow = (rowHS, rowName, rowLop) => {
      if (usernameHS && rowHS && isSameStudentAccount(rowHS, usernameHS)) return true;
      if (hoTenParam && rowName && rowName === hoTenParam) {
        if (!lopParam || !rowLop || rowLop === lopParam) return true;
      }
      return false;
    };

    // 1. Khớp theo colMap chuẩn (tránh lệch cột sau khi đã thêm Điểm TL, Điểm TL Ngắn, Tổng điểm)
    for (let i = dataKetQua.length - 1; i >= 1; i--) {
      const row = dataKetQua[i];
      const rowHS = String(row[colMap.colHS] || "").trim();
      const rowName = String(row[colMap.colHoTen] || "").trim().toLowerCase();
      const rowLop = String(row[colMap.colLop] || "").trim().toUpperCase();
      const rowMaDe = String(row[colMap.colMaDe] || "").trim();
      const rowGV = String(row[colMap.colGV] || "").trim().toLowerCase();
      const rowThoiGianNop = colMap.colThoiGianNop !== -1 ? formatDateValue(row[colMap.colThoiGianNop]) : "";

      const isMatchHS = matchStudentInRow(rowHS, rowName, rowLop);
      const isMatchMaDe = !maDe || rowMaDe.toUpperCase() === maDe.toUpperCase();
      const isMatchGV = !usernameGV || usernameGV === "all" || rowGV === usernameGV || cleanGv(rowGV) === cleanGv(usernameGV);
      const isMatchTime = deleteAll || !thoiGianNop || rowThoiGianNop === thoiGianNop || String(row[colMap.colThoiGianNop] || "").includes(thoiGianNop);

      if (isMatchHS && isMatchMaDe && isMatchGV && isMatchTime) {
        sheetKetQua.deleteRow(i + 1);
        deletedFromKetQua = true;
        if (!deleteAll) break;
      }
    }

    // 2. Fallback bỏ qua thời gian nộp nếu lần 1 chưa khớp
    if (!deletedFromKetQua) {
      const kqAfter = sheetKetQua.getDataRange().getValues();
      for (let i = kqAfter.length - 1; i >= 1; i--) {
        const row = kqAfter[i];
        const rowHS = String(row[colMap.colHS] || "").trim();
        const rowName = String(row[colMap.colHoTen] || "").trim().toLowerCase();
        const rowLop = String(row[colMap.colLop] || "").trim().toUpperCase();
        const rowMaDe = String(row[colMap.colMaDe] || "").trim();
        const rowGV = String(row[colMap.colGV] || "").trim().toLowerCase();

        const isMatchHS = matchStudentInRow(rowHS, rowName, rowLop);
        const isMatchMaDe = !maDe || rowMaDe.toUpperCase() === maDe.toUpperCase();
        const isMatchGV = !usernameGV || usernameGV === "all" || rowGV === usernameGV || cleanGv(rowGV) === cleanGv(usernameGV);

        if (isMatchHS && isMatchMaDe && isMatchGV) {
          sheetKetQua.deleteRow(i + 1);
          deletedFromKetQua = true;
          if (!deleteAll) break;
        }
      }
    }

    // 3. Xóa sạch bản ghi Tự Luận tương ứng trong DATA_TULUAN
    const sheetTuLuan = ss.getSheetByName(SHEETS.TULUAN);
    if (sheetTuLuan) {
      const dataTuLuan = sheetTuLuan.getDataRange().getValues();
      for (let i = dataTuLuan.length - 1; i >= 1; i--) {
        const row = dataTuLuan[i];
        const rowHS = String(row[0] || "").trim();
        const rowLop = String(row[1] || "").trim().toUpperCase();
        const rowName = String(row[2] || "").trim().toLowerCase();
        const rowMaDe = String(row[7] || "").trim();
        const rowThoiGianNop = formatDateValue(row[9]);

        const isMatchHS = matchStudentInRow(rowHS, rowName, rowLop);
        const isMatchMaDe = !maDe || rowMaDe.toUpperCase() === maDe.toUpperCase();
        const isMatchTime = deleteAll || !thoiGianNop || rowThoiGianNop === thoiGianNop || String(row[9] || "").includes(thoiGianNop);

        if (isMatchHS && isMatchMaDe && isMatchTime) {
          sheetTuLuan.deleteRow(i + 1);
          if (!deleteAll) break;
        }
      }
    }

    SpreadsheetApp.flush();

    if (deletedFromKetQua) {
      return createJsonResponse({
        success: true,
        message: "Đã xóa kết quả bài làm khỏi Google Sheets thành công!",
        usernameHS: usernameHS,
        maDe: maDe
      });
    } else {
      // Nếu trên Google Sheets không còn bản ghi (đã bị xóa từ trước hoặc không tồn tại),
      // thì mục tiêu xóa đã hoàn tất, trả về success: true để giao diện đồng bộ sạch
      return createJsonResponse({
        success: true,
        alreadyDeleted: true,
        message: "Bản ghi kết quả của học sinh đã được xóa / không còn trên Google Sheets!",
        usernameHS: usernameHS,
        maDe: maDe
      });
    }
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi xóa kết quả bài thi: " + err.toString()
    });
  }
}

/**
 * Xóa sạch toàn bộ kết quả & bài làm (TN, TL, TL Ngắn) của tất cả học sinh thuộc 1 đề kiểm tra trên Sheet cá nhân
 */
function handleDeleteExamResultsBulk(payload) {
  try {
    const requesterRole = String(payload.requesterRole || payload.quyen || "").trim().toLowerCase();
    if (requesterRole.includes("bgh") || payload.isBGH === true) {
      return createJsonResponse({
        success: false,
        message: "Tài khoản Ban Giám Hiệu chỉ có quyền xem dữ liệu, không được phép xóa kết quả thi!"
      });
    }

    const maDe = String(payload.maDe || "").trim();
    const targetClassRaw = String(payload.lop || "").trim();
    const targetClassUpper = (targetClassRaw && targetClassRaw.toUpperCase() !== "ALL")
      ? formatClassValue(targetClassRaw).toUpperCase()
      : "";

    if (!maDe || maDe.toUpperCase() === "ALL") {
      return createJsonResponse({
        success: false,
        message: "Vui lòng chỉ định rõ một Mã đề kiểm tra để xóa toàn bộ bài làm!"
      });
    }

    const ss = getSpreadsheet();
    const targetMaDeUpper = maDe.toUpperCase();
    let deletedKetQuaCount = 0;
    let deletedTuLuanCount = 0;

    // 1. Xóa toàn bộ dòng khớp trong DATA_KETQUA (Sheet cá nhân GV không lọc rowGV để xóa sạch đề chia sẻ/copy)
    const sheetKetQua = ss.getSheetByName(SHEETS.KETQUA);
    if (sheetKetQua) {
      ensureKetQuaSheetColumns(sheetKetQua);
      const colMap = getKetQuaColMap(sheetKetQua);
      const dataKetQua = sheetKetQua.getDataRange().getValues();
      for (let i = dataKetQua.length - 1; i >= 1; i--) {
        const row = dataKetQua[i];
        const rowMaDe = String(row[colMap.colMaDe] || "").trim().toUpperCase();
        if (rowMaDe !== targetMaDeUpper) continue;

        if (targetClassUpper) {
          const rowLopUpper = formatClassValue(row[colMap.colLop] || "").trim().toUpperCase();
          if (rowLopUpper !== targetClassUpper) continue;
        }

        sheetKetQua.deleteRow(i + 1);
        deletedKetQuaCount++;
      }
    }

    // 2. Xóa toàn bộ dòng khớp trong DATA_TULUAN
    const sheetTuLuan = ss.getSheetByName(SHEETS.TULUAN);
    if (sheetTuLuan) {
      const dataTuLuan = sheetTuLuan.getDataRange().getValues();
      for (let i = dataTuLuan.length - 1; i >= 1; i--) {
        const row = dataTuLuan[i];
        const rowMaDe = String(row[7] || "").trim().toUpperCase();
        if (rowMaDe !== targetMaDeUpper) continue;

        if (targetClassUpper) {
          const rowLopUpper = formatClassValue(row[1] || "").trim().toUpperCase();
          if (rowLopUpper !== targetClassUpper) continue;
        }

        sheetTuLuan.deleteRow(i + 1);
        deletedTuLuanCount++;
      }
    }

    SpreadsheetApp.flush();

    return createJsonResponse({
      success: true,
      maDe: maDe,
      deletedKetQuaCount: deletedKetQuaCount,
      deletedTuLuanCount: deletedTuLuanCount,
      message: `Đã xóa sạch ${deletedKetQuaCount} bài làm khỏi Google Sheets thành công!`
    });
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi xóa hàng loạt kết quả: " + err.toString()
    });
  }
}

/**
 * Xóa một học sinh khỏi Sheet DATA_HOCSINH và Sheet HUB_STUDENTS (nếu có)
 * Payload: { action: "deleteStudent", usernameHS, usernameGV, hubUrl }
 */
function handleDeleteStudent(payload) {
  try {
    const ss = getSpreadsheet();
    const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
    if (!sheetHS) {
      return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_HOCSINH!" });
    }

    const usernameHS = String(payload.usernameHS || "").trim();
    if (!usernameHS) {
      return createJsonResponse({ success: false, message: "Thiếu mã tài khoản học sinh cần xóa!" });
    }

    const dataHS = sheetHS.getDataRange().getValues();
    let deleted = false;
    let deletedName = "";

    for (let i = dataHS.length - 1; i >= 1; i--) {
      const row = dataHS[i];
      const rowHS = String(row[0] || "").trim();
      if (rowHS.toUpperCase() === usernameHS.toUpperCase()) {
        deletedName = String(row[3] || usernameHS);
        sheetHS.deleteRow(i + 1);
        deleted = true;
        break;
      }
    }

    // Nếu trên Sheet này có Sheet HUB_STUDENTS (trường hợp Sheet tổng) thì xóa luôn
    const sheetHubStudents = ss.getSheetByName("HUB_STUDENTS");
    if (sheetHubStudents) {
      const hubData = sheetHubStudents.getDataRange().getValues();
      for (let i = hubData.length - 1; i >= 1; i--) {
        const rowHS = String(hubData[i][0] || "").trim().toUpperCase();
        if (rowHS === usernameHS.toUpperCase()) {
          sheetHubStudents.deleteRow(i + 1);
        }
      }
    }

    // Nếu có truyền hubUrl thì tự động gọi sang Trạm Trung Tâm để xóa đồng bộ
    if (payload.hubUrl && typeof UrlFetchApp !== "undefined") {
      try {
        UrlFetchApp.fetch(payload.hubUrl, {
          method: "post",
          contentType: "text/plain;charset=utf-8",
          payload: JSON.stringify({
            action: "deleteStudent",
            usernameHS: usernameHS,
            usernameGV: payload.usernameGV || ""
          }),
          muteHttpExceptions: true
        });
      } catch (eHub) {}
    }

    if (deleted) {
      return createJsonResponse({
        success: true,
        message: "Đã xóa học sinh \"" + deletedName + "\" (" + usernameHS + ") khỏi Google Sheets thành công!",
        usernameHS: usernameHS
      });
    } else {
      return createJsonResponse({
        success: false,
        message: "Không tìm thấy học sinh có mã \"" + usernameHS + "\" trên Sheet DATA_HOCSINH!"
      });
    }
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi xóa học sinh: " + err.toString()
    });
  }
}

/**
 * Chỉnh sửa thông tin học sinh trong Sheet DATA_HOCSINH
 * Payload: { action: "updateStudent", oldUsername, username, hoTen, lop, ngaySinh, gioiTinh, truong, password, hubUrl, usernameGV }
 */
function handleUpdateStudent(payload) {
  try {
    const ss = getSpreadsheet();
    const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
    if (!sheetHS) {
      return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_HOCSINH!" });
    }

    const oldUsername = String(payload.oldUsername || payload.username || "").trim();
    const newUsername = String(payload.username || payload.newUsername || oldUsername).trim();
    const hoTen = String(payload.hoTen || "").trim();
    const lop = formatClassValue(payload.lop || "").trim().toUpperCase();
    const ngaySinh = formatBirthDateValue(payload.ngaySinh || "");
    const gioiTinh = String(payload.gioiTinh || "").trim();
    const truong = String(payload.truong || "").trim();
    const password = String(payload.password || "").trim();

    if (!oldUsername) {
      return createJsonResponse({ success: false, message: "Thiếu mã tài khoản học sinh cần chỉnh sửa!" });
    }
    if (!newUsername) {
      return createJsonResponse({ success: false, message: "Mã tài khoản học sinh mới không được để trống!" });
    }
    if (!hoTen) {
      return createJsonResponse({ success: false, message: "Họ và tên học sinh không được để trống!" });
    }
    if (!lop) {
      return createJsonResponse({ success: false, message: "Lớp học không được để trống!" });
    }

    const cols = getHocSinhColMap(sheetHS);
    const dataHS = sheetHS.getDataRange().getValues();
    let targetRowIdx = -1;

    // 1. Kiểm tra tài khoản cũ có tồn tại không, và nếu đổi mã tài khoản mới thì mã mới đã bị trùng chưa
    for (let i = 1; i < dataHS.length; i++) {
      const u = String(dataHS[i][cols.colUser] || "").trim();
      if (u.toUpperCase() === oldUsername.toUpperCase()) {
        targetRowIdx = i + 1; // 1-based index trên sheet
      } else if (newUsername.toUpperCase() !== oldUsername.toUpperCase() && u.toUpperCase() === newUsername.toUpperCase()) {
        return createJsonResponse({
          success: false,
          message: "Mã tài khoản mới \"" + newUsername + "\" đã được sử dụng bởi học sinh khác!"
        });
      }
    }

    if (targetRowIdx === -1) {
      return createJsonResponse({
        success: false,
        message: "Không tìm thấy học sinh có mã \"" + oldUsername + "\" trên Sheet DATA_HOCSINH!"
      });
    }

    // 2. Cập nhật dữ liệu vào Sheet DATA_HOCSINH
    const lopToSave = lop.includes("/") ? "'" + lop : lop;
    if (cols.colUser >= 0) sheetHS.getRange(targetRowIdx, cols.colUser + 1).setValue(newUsername);
    if (password && cols.colPass >= 0) sheetHS.getRange(targetRowIdx, cols.colPass + 1).setValue(password);
    if (cols.colClass >= 0) sheetHS.getRange(targetRowIdx, cols.colClass + 1).setValue(lopToSave);
    if (cols.colName >= 0) sheetHS.getRange(targetRowIdx, cols.colName + 1).setValue(hoTen);
    if (cols.colDob >= 0) sheetHS.getRange(targetRowIdx, cols.colDob + 1).setValue(ngaySinh);
    if (cols.colGender >= 0) sheetHS.getRange(targetRowIdx, cols.colGender + 1).setValue(gioiTinh || "Nam");
    if (cols.colSchool >= 0) sheetHS.getRange(targetRowIdx, cols.colSchool + 1).setValue(truong);

    // 3. Nếu đổi mã tài khoản, cập nhật cả kết quả thi cũ trong DATA_KETQUA & DATA_TULUAN
    if (newUsername.toUpperCase() !== oldUsername.toUpperCase()) {
      try {
        const sheetKQ = ss.getSheetByName(SHEETS.KETQUA);
        if (sheetKQ) {
          const kqData = sheetKQ.getDataRange().getValues();
          for (let r = 1; r < kqData.length; r++) {
            if (String(kqData[r][1] || "").trim().toUpperCase() === oldUsername.toUpperCase()) {
              sheetKQ.getRange(r + 1, 2).setValue(newUsername);
              if (hoTen) sheetKQ.getRange(r + 1, 3).setValue(hoTen);
              if (lopToSave) sheetKQ.getRange(r + 1, 4).setValue(lopToSave);
            }
          }
        }
      } catch (eKQ) {}

      try {
        const sheetTL = ss.getSheetByName(SHEETS.TULUAN);
        if (sheetTL) {
          const tlData = sheetTL.getDataRange().getValues();
          for (let r = 1; r < tlData.length; r++) {
            if (String(tlData[r][1] || "").trim().toUpperCase() === oldUsername.toUpperCase()) {
              sheetTL.getRange(r + 1, 2).setValue(newUsername);
              if (hoTen) sheetTL.getRange(r + 1, 3).setValue(hoTen);
              if (lopToSave) sheetTL.getRange(r + 1, 4).setValue(lopToSave);
            }
          }
        }
      } catch (eTL) {}
    }

    // 4. Nếu có truyền hubUrl thì tự động gọi sang Trạm Trung Tâm để đồng bộ dữ liệu sửa
    if (payload.hubUrl && typeof UrlFetchApp !== "undefined") {
      try {
        UrlFetchApp.fetch(payload.hubUrl, {
          method: "post",
          contentType: "text/plain;charset=utf-8",
          payload: JSON.stringify({
            action: "updateStudent",
            oldUsername: oldUsername,
            username: newUsername,
            hoTen: hoTen,
            lop: lop,
            ngaySinh: ngaySinh,
            gioiTinh: gioiTinh,
            truong: truong,
            password: password,
            usernameGV: payload.usernameGV || ""
          }),
          muteHttpExceptions: true
        });
      } catch (eHub) {}
    }

    return createJsonResponse({
      success: true,
      message: "Đã cập nhật thông tin học sinh \"" + hoTen + "\" thành công!",
      student: {
        username: newUsername,
        oldUsername: oldUsername,
        hoTen: hoTen,
        lop: lop,
        ngaySinh: ngaySinh,
        gioiTinh: gioiTinh,
        truong: truong,
        password: password
      }
    });
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi cập nhật học sinh: " + err.toString()
    });
  }
}

/**
 * Thêm mới một học sinh thủ công vào Sheet DATA_HOCSINH
 * Payload: { action: "addStudent", username, password, lop, hoTen, ngaySinh, gioiTinh, truong }
 */
function handleAddStudent(payload) {
  try {
    const ss = getSpreadsheet();
    let sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
    if (!sheetHS) {
      sheetHS = ss.insertSheet(SHEETS.HOCSINH);
      const headers = ["Tài khoản HS", "Mật khẩu", "Lớp", "Họ tên", "Ngày sinh", "Giới tính", "Trường"];
      sheetHS.appendRow(headers);
      formatHeaderRow(sheetHS);
    }

    const username = String(payload.username || "").trim();
    const password = String(payload.password || "123").trim();
    const lop = formatClassValue(payload.lop || "").trim().toUpperCase();
    const hoTen = String(payload.hoTen || "").trim();
    const ngaySinh = formatBirthDateValue(payload.ngaySinh || "");
    const gioiTinh = String(payload.gioiTinh || "Nam").trim();
    const truong = String(payload.truong || "").trim();

    if (!username) {
      return createJsonResponse({ success: false, message: "Mã tài khoản học sinh không được để trống!" });
    }
    if (!hoTen) {
      return createJsonResponse({ success: false, message: "Họ và tên học sinh không được để trống!" });
    }
    if (!lop) {
      return createJsonResponse({ success: false, message: "Lớp học không được để trống!" });
    }

    const dataHS = sheetHS.getDataRange().getValues();
    for (let i = 1; i < dataHS.length; i++) {
      const existingUser = String(dataHS[i][0] || "").trim();
      if (existingUser.toUpperCase() === username.toUpperCase()) {
        return createJsonResponse({
          success: false,
          message: "Mã tài khoản \"" + username + "\" đã tồn tại trên Sheet DATA_HOCSINH! Vui lòng chọn mã khác."
        });
      }
    }

    // Thêm dòng mới: [Tài khoản HS, Mật khẩu, Lớp, Họ tên, Ngày sinh, Giới tính, Trường]
    const sttTrongLop = parseInt(payload.sttTrongLop || 0, 10) || 0;
    const lopToSave = lop.includes("/") ? "'" + lop : lop;
    const newRow = [username, password, lopToSave, hoTen, ngaySinh, gioiTinh, truong];

    // Thu thập tất cả các dòng của lớp này trên Sheet (1-based index)
    const classRows = [];
    for (let i = 1; i < dataHS.length; i++) {
      const rowClass = formatClassValue(dataHS[i][2] || "").trim().toUpperCase();
      if (rowClass === lop) {
        classRows.push(i + 1);
      }
    }

    if (classRows.length > 0) {
      if (sttTrongLop > 0 && sttTrongLop <= classRows.length) {
        // Chèn đúng vị trí STT được chỉ định trong lớp (trước học sinh hiện tại của vị trí đó)
        const targetRow = classRows[sttTrongLop - 1];
        sheetHS.insertRowBefore(targetRow);
        sheetHS.getRange(targetRow, 1, 1, newRow.length).setValues([newRow]);
      } else {
        // Không nhập STT hoặc STT lớn hơn sĩ số lớp: chèn ngay sau học sinh cuối cùng của lớp
        const lastRowOfClass = classRows[classRows.length - 1];
        sheetHS.insertRowAfter(lastRowOfClass);
        sheetHS.getRange(lastRowOfClass + 1, 1, 1, newRow.length).setValues([newRow]);
      }
    } else {
      // Lớp chưa có trên Sheet:
      if (sttTrongLop > 0 && (sttTrongLop + 1) <= sheetHS.getLastRow()) {
        // Người dùng nhập STT cụ thể: Chèn đúng vào dòng thứ sttTrongLop của danh sách học sinh trên Sheet, đẩy toàn bộ học sinh phía sau xuống!
        const targetRow = sttTrongLop + 1; // Vì dòng 1 là tiêu đề
        sheetHS.insertRowBefore(targetRow);
        sheetHS.getRange(targetRow, 1, 1, newRow.length).setValues([newRow]);
      } else {
        // Không nhập STT hoặc STT vượt quá số dòng hiện tại: thêm vào cuối bảng
        sheetHS.appendRow(newRow);
      }
    }

    const positionMsg = sttTrongLop > 0
      ? (" (STT " + sttTrongLop + ")")
      : (" (cuối danh sách)");

    return createJsonResponse({
      success: true,
      message: "Đã thêm mới học sinh \"" + hoTen + "\" (" + username + ")" + positionMsg + " vào Google Sheets thành công!",
      student: {
        username: username,
        password: password,
        lop: lop,
        hoTen: hoTen,
        ngaySinh: ngaySinh,
        gioiTinh: gioiTinh,
        truong: truong,
        sttTrongLop: sttTrongLop
      }
    });
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi thêm học sinh: " + err.toString()
    });
  }
}

/**
 * ============================================================================
 * CHỨC NĂNG CẬP NHẬT CHUYỂN LỚP CHO HỌC SINH TRÊN SHEET GIÁO VIÊN
 * Nhận lệnh từ Trạm Trung Tâm khi Admin chuyển lớp cho học sinh:
 * - Nếu GV dạy lớp cũ nhưng không dạy lớp mới -> Bỏ/Xóa học sinh khỏi DATA_HOCSINH
 * - Nếu GV có dạy lớp mới -> Cập nhật hoặc Thêm học sinh vào DATA_HOCSINH ở đúng vị trí targetPosition
 * - Cập nhật toàn bộ điểm thi DATA_KETQUA và DATA_TULUAN sang lớp mới
 * ============================================================================
 */
function handleTransferStudentClass(payload) {
  try {
    const ss = getSpreadsheet();
    const sheetHS = ss.getSheetByName(SHEETS.HOCSINH);
    const sheetKQ = ss.getSheetByName(SHEETS.KETQUA);
    const sheetTL = ss.getSheetByName(SHEETS.TULUAN);
    const sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);

    const usernameHS = String(payload.usernameHS || "").trim();
    const oldClass = formatClassValue(payload.oldClass || "").trim().toUpperCase();
    const newClass = formatClassValue(payload.newClass || "").trim().toUpperCase();
    const targetPosition = payload.targetPosition !== undefined && payload.targetPosition !== null && payload.targetPosition !== "" ? parseInt(payload.targetPosition, 10) : null;
    const studentData = payload.studentData || {};

    if (!usernameHS || !newClass) {
      return createJsonResponse({ success: false, message: "Thiếu dữ liệu chuyển lớp!" });
    }

    const lopToSave = newClass.includes("/") ? "'" + newClass : newClass;

    // 1. Kiểm tra giáo viên này giảng dạy những lớp nào
    let teacherClasses = [];
    if (sheetGV) {
      ensureGiaoVienSheetColumns(sheetGV);
      const gvCols = getGiaoVienColMap(sheetGV);
      const gvData = sheetGV.getDataRange().getValues();
      for (let i = 1; i < gvData.length; i++) {
        const cStr = String(gvData[i][gvCols.colClass] || "");
        cStr.split(/[,;\s]+/).forEach(function(c) {
          const cleaned = formatClassValue(c).trim().toUpperCase();
          if (cleaned && !teacherClasses.includes(cleaned)) teacherClasses.push(cleaned);
        });
      }
    }

    const isTeachingOld = oldClass && teacherClasses.includes(oldClass);
    const isTeachingNew = teacherClasses.includes(newClass);
    const isAll = teacherClasses.length === 0 || teacherClasses.includes("ALL") || teacherClasses.includes("TẤT CẢ");

    // 2. Cập nhật Sheet DATA_HOCSINH
    let studentAction = "none";
    if (sheetHS) {
      const hsCols = getHocSinhColMap(sheetHS);
      const hsData = sheetHS.getDataRange().getValues();
      const header = hsData[0];
      const rows = hsData.slice(1);

      let studentIdx = -1;
      for (let i = 0; i < rows.length; i++) {
        if (isSameStudentAccount(rows[i][hsCols.colUser], usernameHS)) {
          studentIdx = i;
          break;
        }
      }

      if (studentIdx !== -1) {
        if (!isTeachingNew && !isAll) {
          // Giáo viên không dạy lớp mới -> BỎ/Xóa học sinh khỏi Sheet này
          rows.splice(studentIdx, 1);
          studentAction = "removed";
        } else {
          // Giáo viên có dạy lớp mới -> Cập nhật lớp và di chuyển vị trí STT
          const studentRow = rows[studentIdx];
          studentRow[hsCols.colClass] = lopToSave;
          rows.splice(studentIdx, 1);

          const newClassIndices = [];
          for (let i = 0; i < rows.length; i++) {
            const c = formatClassValue(rows[i][hsCols.colClass]).trim().toUpperCase();
            if (c === newClass) newClassIndices.push(i);
          }

          if (newClassIndices.length === 0) {
            rows.push(studentRow);
          } else if (targetPosition !== null && !isNaN(targetPosition) && targetPosition > 0) {
            if (targetPosition <= 1) rows.splice(newClassIndices[0], 0, studentRow);
            else if (targetPosition > newClassIndices.length) rows.splice(newClassIndices[newClassIndices.length - 1] + 1, 0, studentRow);
            else rows.splice(newClassIndices[targetPosition - 1], 0, studentRow);
          } else {
            rows.splice(newClassIndices[newClassIndices.length - 1] + 1, 0, studentRow);
          }
          studentAction = "updated";
        }
      } else {
        // Học sinh chưa có trên Sheet này nhưng giáo viên này có dạy lớp mới -> THÊM học sinh vào
        if (isTeachingNew || isAll) {
          const maxCol = Math.max(header.length, sheetHS.getLastColumn(), 7);
          const newRow = new Array(maxCol).fill("");
          newRow[hsCols.colUser] = usernameHS;
          newRow[hsCols.colPass] = studentData.password || "123";
          newRow[hsCols.colClass] = lopToSave;
          newRow[hsCols.colName] = studentData.hoTen || "";
          newRow[hsCols.colDob] = studentData.ngaySinh || "";
          newRow[hsCols.colGender] = studentData.gioiTinh || "Nam";
          newRow[hsCols.colSchool] = studentData.truong || "";

          const newClassIndices = [];
          for (let i = 0; i < rows.length; i++) {
            const c = formatClassValue(rows[i][hsCols.colClass]).trim().toUpperCase();
            if (c === newClass) newClassIndices.push(i);
          }

          if (newClassIndices.length === 0) {
            rows.push(newRow);
          } else if (targetPosition !== null && !isNaN(targetPosition) && targetPosition > 0) {
            if (targetPosition <= 1) rows.splice(newClassIndices[0], 0, newRow);
            else if (targetPosition > newClassIndices.length) rows.splice(newClassIndices[newClassIndices.length - 1] + 1, 0, newRow);
            else rows.splice(newClassIndices[targetPosition - 1], 0, newRow);
          } else {
            rows.splice(newClassIndices[newClassIndices.length - 1] + 1, 0, newRow);
          }
          studentAction = "added";
        }
      }

      // Ghi lại toàn bộ bảng DATA_HOCSINH
      const maxCol = Math.max(header.length, sheetHS.getLastColumn(), 7);
      const formattedRows = rows.map(function(r) {
        const copyR = r.slice(0);
        while (copyR.length < maxCol) copyR.push("");
        return copyR.slice(0, maxCol);
      });
      sheetHS.clearContents();
      sheetHS.appendRow(header);
      formatHeaderRow(sheetHS);
      if (formattedRows.length > 0) {
        sheetHS.getRange(2, 1, formattedRows.length, maxCol).setValues(formattedRows);
      }
    }

    // 3. Cập nhật DATA_KETQUA trên Sheet GV
    let kqUpdated = 0;
    if (sheetKQ) {
      ensureKetQuaSheetColumns(sheetKQ);
      const kqCols = getKetQuaColMap(sheetKQ);
      const kqData = sheetKQ.getDataRange().getValues();
      for (let r = 1; r < kqData.length; r++) {
        if (isSameStudentAccount(kqData[r][kqCols.colHS], usernameHS)) {
          sheetKQ.getRange(r + 1, kqCols.colLop + 1).setValue(lopToSave);
          kqUpdated++;
        }
      }

      // Nếu giáo viên tiếp nhận học sinh mới và trên Sheet chưa có kết quả cũ, nạp kết quả từ Hub sang
      if (kqUpdated === 0 && (isTeachingNew || isAll) && Array.isArray(payload.ketQuaRows)) {
        payload.ketQuaRows.forEach(function(item) {
          const newRowKQ = new Array(Math.max(sheetKQ.getLastColumn(), 15)).fill("");
          newRowKQ[kqCols.colHS] = usernameHS;
          newRowKQ[kqCols.colLop] = lopToSave;
          newRowKQ[kqCols.colHoTen] = studentData.hoTen || "";
          newRowKQ[kqCols.colNgaySinh] = studentData.ngaySinh || "";
          newRowKQ[kqCols.colGioiTinh] = studentData.gioiTinh || "";
          newRowKQ[kqCols.colTruong] = studentData.truong || "";
          newRowKQ[kqCols.colDangNhap] = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "dd/MM/yyyy HH:mm:ss");
          newRowKQ[kqCols.colMaDe] = item.maDe || "";
          newRowKQ[kqCols.colGV] = item.usernameGV || "";
          newRowKQ[kqCols.colDiemTN] = item.diemTN !== undefined ? item.diemTN : "";
          newRowKQ[kqCols.colDiemTL] = item.diemTL !== undefined ? item.diemTL : "";
          newRowKQ[kqCols.colTongDiem] = item.tongDiem !== undefined ? item.tongDiem : "";
          newRowKQ[kqCols.colSoCau] = item.soCau || "";
          newRowKQ[kqCols.colThoiGianNop] = item.thoiGianNop || "";
          newRowKQ[kqCols.colChiTiet] = item.chiTiet || "";
          sheetKQ.appendRow(newRowKQ);
          kqUpdated++;
        });
      }
    }

    // 4. Cập nhật DATA_TULUAN trên Sheet GV
    let tlUpdated = 0;
    if (sheetTL) {
      const tlData = sheetTL.getDataRange().getValues();
      for (let r = 1; r < tlData.length; r++) {
        if (isSameStudentAccount(tlData[r][0], usernameHS)) {
          sheetTL.getRange(r + 1, 2).setValue(lopToSave);
          tlUpdated++;
        }
      }

      // Nếu giáo viên tiếp nhận và trên Sheet chưa có bài tự luận cũ, nạp từ Hub sang
      if (tlUpdated === 0 && (isTeachingNew || isAll) && Array.isArray(payload.tuLuanRows)) {
        payload.tuLuanRows.forEach(function(rowArray) {
          if (Array.isArray(rowArray) && rowArray.length > 0) {
            const copyTL = rowArray.slice(0);
            copyTL[1] = lopToSave;
            sheetTL.appendRow(copyTL);
            tlUpdated++;
          }
        });
      }
    }

    return createJsonResponse({
      success: true,
      message: `Đã cập nhật chuyển lớp trên Sheet Giáo viên (${studentAction}), cập nhật ${kqUpdated} kết quả trắc nghiệm và ${tlUpdated} bài tự luận!`,
      usernameHS: usernameHS,
      newClass: newClass,
      studentAction: studentAction,
      kqUpdated: kqUpdated,
      tlUpdated: tlUpdated
    });
  } catch (err) {
    return createJsonResponse({
      success: false,
      message: "Lỗi chuyển lớp trên Sheet Giáo viên: " + err.toString()
    });
  }
}

/**
 * Cập nhật danh sách lớp giảng dạy cho Giáo viên trên Sheet DATA_GIAOVIEN
 */
function handleUpdateTeacherClasses(payload) {
  try {
    const ss = getSpreadsheet();
    const sheetGV = ss.getSheetByName(SHEETS.GIAOVIEN);
    if (!sheetGV) return createJsonResponse({ success: false, message: "Không tìm thấy Sheet DATA_GIAOVIEN!" });

    const usernameGV = String(payload.usernameGV || "").trim();
    const lopGiangDay = String(payload.lopGiangDay || "").trim();
    if (!usernameGV) return createJsonResponse({ success: false, message: "Thiếu mã tài khoản giáo viên!" });

    ensureGiaoVienSheetColumns(sheetGV);
    const cols = getGiaoVienColMap(sheetGV);
    const data = sheetGV.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (isSameTeacherAccount(data[i][cols.colUser], usernameGV)) {
        sheetGV.getRange(i + 1, cols.colClass + 1).setValue(lopGiangDay);
        return createJsonResponse({ success: true, message: "Đã cập nhật danh sách lớp giảng dạy thành công!" });
      }
    }

    return createJsonResponse({ success: false, message: "Không tìm thấy thông tin Giáo viên trên hệ thống!" });
  } catch (err) {
    return createJsonResponse({ success: false, message: "Lỗi cập nhật lớp giảng dạy: " + err.toString() });
  }
}
