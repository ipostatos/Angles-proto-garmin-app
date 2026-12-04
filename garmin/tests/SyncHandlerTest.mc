import Toybox.Application.Storage;
import Toybox.Lang;
import Toybox.Test;

(:test)
function staleUnpairedKeepsNewToken(logger as Logger) as Boolean {
    // a 401 for an old token arrives after pairing gave the watch a new one
    Storage.setValue("token", "NEWTOKEN-NEWTOKEN-NEWTOKEN-NEWTO");
    Storage.setValue("pairCode", "123456");
    Storage.setValue("pairClaim", "AbCdEfGhIjKlMnOpQrSt_-");
    new SyncHandler("OLDTOKEN-OLDTOKEN-OLDTOKEN-OLDTO").onResponse(401, null);
    Test.assertEqual(Storage.getValue("token"), "NEWTOKEN-NEWTOKEN-NEWTOKEN-NEWTO");
    Test.assertEqual(Storage.getValue("pairClaim"), "AbCdEfGhIjKlMnOpQrSt_-");
    Storage.clearValues();
    return true;
}

(:test)
function unpairedForCurrentTokenForgetsIt(logger as Logger) as Boolean {
    Storage.setValue("token", "OLDTOKEN-OLDTOKEN-OLDTOKEN-OLDTO");
    Storage.setValue("station", "Saw 1");
    new SyncHandler("OLDTOKEN-OLDTOKEN-OLDTOKEN-OLDTO").onResponse(401, null);
    Test.assert(Storage.getValue("token") == null);
    Test.assert(Storage.getValue("station") == null);
    Storage.clearValues();
    return true;
}
