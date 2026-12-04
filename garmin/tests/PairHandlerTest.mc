import Toybox.Application.Storage;
import Toybox.Lang;
import Toybox.Test;

(:test)
function closedWindowIsRememberedThenCleared(logger as Logger) as Boolean {
    Storage.clearValues();
    new PairHandler().onResponse(403, { "e" => "closed" });
    Test.assertEqual(Storage.getValue("pairClosed"), true);
    Test.assertEqual(pairPollAction(), :pair);
    new PairHandler().onResponse(200, { "c" => "123456", "q" => "AbCdEfGhIjKlMnOpQrSt_-", "k" => "NEWTOKEN-NEWTOKEN-NEWTOKEN-NEWTO" });
    Test.assert(Storage.getValue("pairClosed") == null);
    Test.assertEqual(pairPollAction(), :sync);
    Storage.clearValues();
    return true;
}
