import Toybox.Application.Storage;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Timer;
import Toybox.WatchUi;

// Pairing: shows a QR code (PAIR_URL + one-time claim) that the admin scans
// with the phone camera, with the 6-digit code under it as a fallback, and
// asks the server every few seconds until the watch is approved.
const PAIR_POLL_MS = 5000;

class PairView extends WatchUi.View {
    hidden var _timer as Timer.Timer or Null = null;
    hidden var _error as String or Null = null;
    hidden var _done as Boolean = false;
    // true when this is the app's first screen (a watch that was never paired)
    hidden var _root as Boolean;
    hidden var _qr as QrCode or Null = null;
    hidden var _qrFor as String or Null = null;
    hidden var _layout as QrLayout or Null = null;

    function initialize(root as Boolean) {
        View.initialize();
        _root = root;
    }

    function isRoot() as Boolean {
        return _root;
    }

    function onLayout(dc as Graphics.Dc) as Void {
        var sub = (WatchUi has :getSubscreen) ? WatchUi.getSubscreen() : null;
        // the QR size depends only on the URL length, which is fixed
        var n = QrEncoder.sizeFor((PAIR_URL + "0000000000000000000000").toUtf8Array().size(), QrEncoder.ECC_M);
        _layout = n == 0 ? null :
            QrRenderer.computeLayout(dc.getWidth(), dc.getHeight(), System.getDeviceSettings().screenShape, sub, n);
    }

    function onShow() as Void {
        gPairView = self;
        // Always a fresh code and claim: an old QR may have expired on the server.
        startPairing();
        _timer = new Timer.Timer();
        _timer.start(method(:poll), PAIR_POLL_MS, true);
    }

    function onHide() as Void {
        if (_timer != null) {
            _timer.stop();
            _timer = null;
        }
        if (gPairView == self) {
            gPairView = null;
        }
    }

    function poll() as Void {
        if (pairPollAction() == :sync) {
            syncFromPhone();
        } else {
            startPairing();
        }
    }


    function update(error as String or Null) as Void {
        _error = error;
        WatchUi.requestUpdate();
    }

    // Approved: show the station, then back to the holds screen.
    function paired() as Void {
        _done = true;
        if (_timer != null) {
            _timer.stop();
        }
        pulseNext();
        WatchUi.requestUpdate();
        _timer = new Timer.Timer();
        _timer.start(method(:leave), 1500, false);
    }

    function leave() as Void {
        if (!_root) {
            WatchUi.popView(WatchUi.SLIDE_RIGHT);
        }
        showHolds();
    }

    // The QR for the current claim, encoded once per claim.
    hidden function currentQr() as QrCode or Null {
        var claim = Storage.getValue("pairClaim");
        if (!(claim instanceof String)) {
            return null;
        }
        if (_qrFor == null || !(_qrFor as String).equals(claim)) {
            _qr = QrEncoder.encodeText(PAIR_URL + claim, QrEncoder.ECC_M, 0);
            _qrFor = claim;
        }
        return _qr;
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var center = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
        if (_done) {
            dc.setColor(0x00C040, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.42, Graphics.FONT_MEDIUM, "PAIRED", center);
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            var st = Storage.getValue("station");
            dc.drawText(w / 2, h * 0.58, Graphics.FONT_SMALL, st instanceof String ? st : "", center);
            return;
        }
        var code = Storage.getValue("pairCode");
        var qr = currentQr();
        if (qr != null && _layout != null && (_layout as QrLayout).modulePx >= 2) {
            var l = _layout as QrLayout;
            var pad = l.quiet * l.modulePx;
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_WHITE);
            dc.fillRectangle(l.x - pad, l.y - pad, l.side + 2 * pad, l.side + 2 * pad);
            QrRenderer.drawModules(dc, qr as QrCode, l.x, l.y, l.modulePx);
            if (code instanceof String && l.textY >= 0) {
                dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
                dc.drawText(w / 2, l.textY + dc.getFontHeight(Graphics.FONT_XTINY) / 2 + 2, Graphics.FONT_XTINY, code, center);
            }
        } else if (code instanceof String) {
            // no claim (older server) or a screen too small for the QR: the code as before
            dc.drawText(w / 2, h * 0.18, Graphics.FONT_SMALL, "PAIR WATCH", center);
            dc.setColor(0x00C040, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.44, Graphics.FONT_NUMBER_MEDIUM, code, center);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.66, Graphics.FONT_XTINY, "Admin: SETTINGS", center);
            dc.drawText(w / 2, h * 0.66 + dc.getFontHeight(Graphics.FONT_XTINY), Graphics.FONT_XTINY, "Pair with a code", center);
        } else if (Storage.getValue("pairClosed") == true) {
            // the window is closed: the QR comes by itself once the admin opens it
            var lh = dc.getFontHeight(Graphics.FONT_XTINY);
            dc.drawText(w / 2, h * 0.24, Graphics.FONT_SMALL, "PAIR WATCH", center);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.44, Graphics.FONT_XTINY, "Admin: SETTINGS", center);
            dc.drawText(w / 2, h * 0.44 + lh, Graphics.FONT_XTINY, "OPEN PAIRING", center);
            dc.drawText(w / 2, h * 0.44 + 2 * lh + 6, Graphics.FONT_XTINY, "waiting...", center);
        } else {
            dc.drawText(w / 2, h * 0.18, Graphics.FONT_SMALL, "PAIR WATCH", center);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.46, Graphics.FONT_SMALL, "getting code...", center);
        }
        if (_error != null) {
            dc.setColor(0xFF4040, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.86, Graphics.FONT_XTINY, _error, center);
        }
    }
}

class PairDelegate extends WatchUi.BehaviorDelegate {
    hidden var _v as PairView;

    function initialize(v as PairView) {
        BehaviorDelegate.initialize();
        _v = v;
    }

    // START: a fresh code and QR right away.
    function onSelect() as Boolean {
        _v.update(null);
        startPairing();
        return true;
    }

    // BACK on the first screen goes to the holds instead of closing the app.
    function onBack() as Boolean {
        if (_v.isRoot()) {
            showHolds();
            return true;
        }
        return false;
    }
}
