export const APPS_SCRIPT_TEMPLATE = `/**
 * Google Apps Script — Nhật Ký Lộ Trình (Km & Giờ Lạnh)
 * Dán toàn bộ đoạn mã này vào Extensions -> Apps Script trong Google Sheet của bạn,
 * sau đó chọn Deploy -> New deployment -> Web app:
 *   - Execute as: Me
 *   - Who has access: Anyone (Bất kỳ ai)
 */
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheets()[0];
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'ping';

    if (action === 'listTrips') {
      ensureHeaders_(sheet);
      var lastRow = sheet.getLastRow();
      var trips = [];
      if (lastRow >= 3) {
        var rows = sheet.getRange(3, 1, lastRow - 2, 27).getValues();
        for (var i = rows.length - 1; i >= 0; i--) {
          var r = rows[i];
          var id = String(r[0] || '').trim();
          var bks = String(r[3] || '').trim();
          if (!id && !bks) continue;

          var driverRaw = String(r[4] || '').trim();
          var driverParts = driverRaw.split(' / ');
          var driver1 = driverParts[0] || '';
          var driver2 = driverParts.slice(1).join(' / ');

          var routeRaw = String(r[6] || '').trim();
          var routeParts = routeRaw.split(' - ');
          var origin = routeParts[0] || '';
          var destination = routeParts.slice(1).join(' - ');

          var kdKm = Number(r[11]) || 0;
          var knKm = Number(r[14]) || 0;
          var pvKm = Number(r[17]) || 0;
          var bdKm = Number(r[20]) || 0;

          var tripType = 'ket_noi';
          if (r[9] !== '' || r[10] !== '' || kdKm > 0) tripType = 'kinh_doanh';
          else if (r[15] !== '' || r[16] !== '' || pvKm > 0) tripType = 'pvdc';
          else if (r[18] !== '' || r[19] !== '' || bdKm > 0) tripType = 'bdsc';

          var coldStart = String(r[24] || '').trim();
          var coldEnd = String(r[25] || '').trim();
          var coldMinutes = parseColdMinutes_(coldStart, coldEnd);

          trips.push({
            id: id || ('sheet-row-' + (i + 3)),
            startDate: formatSheetDate_(r[1]),
            endDate: formatSheetDate_(r[2]),
            bks: bks,
            tripType: tripType,
            driver1: driver1,
            driver2: driver2,
            mcx: String(r[5] || '').trim(),
            customerName: String(r[8] || '').trim(),
            servicePostOffice: String(r[7] || '').trim(),
            origin: origin,
            destination: destination,
            kmStart: Number(r[21]) || 0,
            kmEnd: Number(r[22]) || 0,
            kmTotal: Number(r[23]) || 0,
            coldStart: coldStart,
            coldEnd: coldEnd,
            coldDurationMinutes: coldMinutes,
            sheetSyncStatus: 'synced',
            sheetSyncError: '',
            createdAt: '',
            updatedAt: ''
          });
        }
      }
      return jsonOut_({ ok: true, trips: trips });
    }

    return jsonOut_({
      ok: true,
      message: 'Ket noi thanh cong toi Google Sheet: ' + ss.getName()
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut_({ ok: false, error: 'Thieu du lieu postData.' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheets()[0];
    var data = JSON.parse(e.postData.contents);

    if (data && data.action === 'ping') {
      return jsonOut_({
        ok: true,
        message: 'Ket noi thanh cong toi Google Sheet: ' + ss.getName()
      });
    }

    ensureHeaders_(sheet);

    var driverDisplay = data.driver2
      ? data.driver1 + ' / ' + data.driver2
      : (data.driver1 || '');

    var routeText = (data.origin || '') + ' - ' + (data.destination || '');
    var t = data.tripType;

    var kdStart = t === 'kinh_doanh' ? data.kmStart : '';
    var kdEnd   = t === 'kinh_doanh' ? data.kmEnd   : '';
    var kdTotal = t === 'kinh_doanh' ? data.kmTotal : 0;

    var knStart = t === 'ket_noi' ? data.kmStart : '';
    var knEnd   = t === 'ket_noi' ? data.kmEnd   : '';
    var knTotal = t === 'ket_noi' ? data.kmTotal : 0;

    var pvStart = t === 'pvdc' ? data.kmStart : '';
    var pvEnd   = t === 'pvdc' ? data.kmEnd   : '';
    var pvTotal = t === 'pvdc' ? data.kmTotal : 0;

    var bdStart = t === 'bdsc' ? data.kmStart : '';
    var bdEnd   = t === 'bdsc' ? data.kmEnd   : '';
    var bdTotal = t === 'bdsc' ? data.kmTotal : 0;

    var rowValues = [
      data.id || '',
      data.startDate || '',
      data.endDate || '',
      data.bks || '',
      driverDisplay,
      data.mcx || '',
      routeText,
      data.servicePostOffice || '',
      data.customerName || '',
      kdStart, kdEnd, kdTotal,
      knStart, knEnd, knTotal,
      pvStart, pvEnd, pvTotal,
      bdStart, bdEnd, bdTotal,
      data.kmStart, data.kmEnd, data.kmTotal,
      data.coldStart || '',
      data.coldEnd || '',
      data.coldDurationFormatted || ''
    ];

    var lastRow = sheet.getLastRow();
    var updated = false;
    if (data.id && lastRow >= 3) {
      var idCol = sheet.getRange(3, 1, lastRow - 2, 1).getValues();
      for (var i = 0; i < idCol.length; i++) {
        if (String(idCol[i][0]) === String(data.id)) {
          sheet.getRange(i + 3, 1, 1, rowValues.length).setValues([rowValues]);
          updated = true;
          break;
        }
      }
    }

    if (!updated) {
      sheet.appendRow(rowValues);
    }

    return jsonOut_({ ok: true, updated: updated });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatSheetDate_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function parseColdMinutes_(startStr, endStr) {
  var m1 = /^(\\d+):(\\d{2})$/.exec(startStr);
  var m2 = /^(\\d+):(\\d{2})$/.exec(endStr);
  if (!m1 || !m2) return 0;
  var s = parseInt(m1[1], 10) * 60 + parseInt(m1[2], 10);
  var e = parseInt(m2[1], 10) * 60 + parseInt(m2[2], 10);
  return e >= s ? (e - s) : 0;
}

function ensureHeaders_(sheet) {
  if (sheet.getLastRow() >= 2) return;
  sheet.clear();

  var row1 = [
    'ID', 'Ngày bắt đầu', 'Ngày kết thúc', 'BKS', 'Tên lái xe', 'MCX',
    'LỘ TRÌNH GIẤY', 'BC sử dụng', 'MKH',
    'Kinh doanh', '', '',
    'Kết nối', '', '',
    'PVĐC', '', '',
    'BDSC', '', '',
    'Tổng', '', '',
    'Giờ lạnh', '', ''
  ];
  var row2 = [
    'ID', 'Ngày bắt đầu', 'Ngày kết thúc', 'BKS', 'Tên lái xe', 'MCX',
    'LỘ TRÌNH GIẤY', 'BC sử dụng', 'MKH',
    'đầu', 'cuối', 'km',
    'đầu', 'cuối', 'km',
    'đầu', 'cuối', 'km',
    'đầu', 'cuối', 'km',
    'km đầu', 'km cuối', 'số km',
    'bắt đầu', 'kết thúc', 'tổng giờ'
  ];

  sheet.getRange(1, 1, 1, row1.length).setValues([row1]);
  sheet.getRange(2, 1, 1, row2.length).setValues([row2]);

  for (var col = 1; col <= 9; col++) {
    sheet.getRange(1, col, 2, 1).merge();
  }
  var groupStarts = [10, 13, 16, 19, 22, 25];
  groupStarts.forEach(function(startCol) {
    sheet.getRange(1, startCol, 1, 3).merge();
  });

  sheet.getRange(1, 1, 2, row1.length)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(2);
  sheet.hideColumns(1);
}
`;
