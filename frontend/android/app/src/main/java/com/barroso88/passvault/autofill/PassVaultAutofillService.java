package com.barroso88.passvault.autofill;

import android.app.PendingIntent;
import android.app.assist.AssistStructure;
import android.content.Intent;
import android.os.Build;
import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.Dataset;
import android.service.autofill.FillCallback;
import android.service.autofill.FillContext;
import android.service.autofill.FillRequest;
import android.service.autofill.FillResponse;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveRequest;
import android.widget.RemoteViews;
import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
import com.barroso88.passvault.R;
import java.util.List;

/** Offers PassVault on login forms. No login is read here: that happens after the user unlocks. */
@RequiresApi(Build.VERSION_CODES.O)
public class PassVaultAutofillService extends AutofillService {
    private static int requests = 0;

    @Override
    public void onFillRequest(@NonNull FillRequest request, @NonNull CancellationSignal cancel, @NonNull FillCallback callback) {
        List<FillContext> contexts = request.getFillContexts();
        AssistStructure structure = contexts.get(contexts.size() - 1).getStructure();
        LoginForm form = new VaultStore(this).exists() ? LoginForm.find(structure, getPackageName()) : null;
        if (form == null) {
            callback.onSuccess(null);
            return;
        }
        // Android adds the form to this intent, so it has to be mutable. It names our own private screen.
        int flags = PendingIntent.FLAG_CANCEL_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent unlock = PendingIntent.getActivity(this, ++requests, new Intent(this, FillActivity.class), flags);

        RemoteViews row = row(getPackageName(), getString(R.string.autofill_offer), form.webHost.isEmpty() ? getString(R.string.autofill_tap) : form.webHost);
        Dataset.Builder dataset = new Dataset.Builder(row).setAuthentication(unlock.getIntentSender());
        if (form.username != null) dataset.setValue(form.username, null);
        if (form.password != null) dataset.setValue(form.password, null);
        callback.onSuccess(new FillResponse.Builder().addDataset(dataset.build()).build());
    }

    @Override
    public void onSaveRequest(@NonNull SaveRequest request, @NonNull SaveCallback callback) {
        callback.onSuccess();
    }

    static RemoteViews row(String packageName, String title, String detail) {
        RemoteViews row = new RemoteViews(packageName, R.layout.autofill_offer);
        row.setTextViewText(R.id.offer_title, title);
        row.setTextViewText(R.id.offer_detail, detail);
        return row;
    }
}
