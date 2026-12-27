package com.barroso88.passvault.autofill;

import android.app.assist.AssistStructure;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.service.autofill.Dataset;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.WindowManager;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.barroso88.passvault.R;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** Asks for the fingerprint, then hands the chosen login to the form that asked for it. */
@RequiresApi(Build.VERSION_CODES.O)
public class FillActivity extends AppCompatActivity {
    private static final int MOST_RESULTS = 30;
    private static final int[] TILE_COLORS = { 0xFFD32A3F, 0xFF1D63DC, 0xFF1A8446, 0xFF7A3FD1, 0xFFC2560C, 0xFF0C7C8C };

    private static final class Entry {
        String id, title, username, password, url;
        Matcher.Match match;
    }

    private VaultStore store;
    private LoginForm form;
    private String place;
    private String placeName;
    private boolean open = false;
    private final List<Entry> entries = new ArrayList<>();
    private LinearLayout list;
    private TextView heading;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        setResult(RESULT_CANCELED);
        store = new VaultStore(this);
        AssistStructure structure = getIntent().getParcelableExtra(AutofillManager.EXTRA_ASSIST_STRUCTURE);
        form = LoginForm.find(structure, getPackageName());
        if (form == null || !store.exists()) {
            finish();
            return;
        }
        boolean web = !form.webHost.isEmpty();
        place = web ? "web:" + form.webHost : "app:" + form.packageName;
        placeName = web ? form.webHost : appName(form.packageName);
        askWho();
    }

    private String appName(String packageName) {
        PackageManager packages = getPackageManager();
        try {
            return packages.getApplicationLabel(packages.getApplicationInfo(packageName, 0)).toString();
        } catch (PackageManager.NameNotFoundException e) {
            return packageName;
        }
    }

    private void askWho() {
        // Android 9 and 10 do not accept "strong or PIN" together; the key itself still refuses a weak face scan.
        int accepted = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? Authenticators.BIOMETRIC_STRONG : Authenticators.BIOMETRIC_WEAK) | Authenticators.DEVICE_CREDENTIAL;
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle(getString(R.string.app_name))
            .setSubtitle(getString(R.string.autofill_unlock_for, placeName))
            .setAllowedAuthenticators(accepted)
            .setConfirmationRequired(false)
            .build();
        new BiometricPrompt(this, ContextCompat.getMainExecutor(this), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                load();
            }

            @Override
            public void onAuthenticationError(int code, @NonNull CharSequence message) {
                finish();
            }
        }).authenticate(info);
    }

    private void load() {
        try {
            JSONArray saved = new JSONArray(store.open());
            Set<String> linked = store.linked(place);
            for (int i = 0; i < saved.length(); i++) {
                JSONObject item = saved.getJSONObject(i);
                Entry entry = new Entry();
                entry.id = item.optString("id");
                entry.title = item.optString("title");
                entry.username = item.optString("username");
                entry.password = item.optString("password");
                entry.url = item.optString("url");
                entry.match = form.webHost.isEmpty()
                    ? Matcher.forApp(entry.url, form.packageName)
                    : Matcher.forSite(entry.url, form.webHost, form.insecure);
                if (entry.match == Matcher.Match.NONE && linked.contains(entry.id)) entry.match = Matcher.Match.LIKELY;
                entries.add(entry);
            }
        } catch (Exception e) {
            Toast.makeText(this, R.string.autofill_failed, Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        List<Entry> matches = matches();
        if (matches.size() == 1 && matches.get(0).match == Matcher.Match.EXACT) {
            fill(matches.get(0));
            return;
        }
        open = true;
        showList();
    }

    private List<Entry> matches() {
        List<Entry> found = new ArrayList<>();
        for (Entry entry : entries) if (entry.match == Matcher.Match.EXACT) found.add(entry);
        for (Entry entry : entries) if (entry.match == Matcher.Match.LIKELY) found.add(entry);
        return found;
    }

    private void showList() {
        setContentView(R.layout.autofill_picker);
        findViewById(R.id.picker_outside).setOnClickListener((view) -> finish());
        ((TextView) findViewById(R.id.picker_place)).setText(getString(R.string.autofill_fill_in, placeName));
        list = findViewById(R.id.picker_list);
        heading = findViewById(R.id.picker_heading);
        EditText search = findViewById(R.id.picker_search);
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
            @Override public void afterTextChanged(Editable text) { show(text.toString()); }
        });
        show("");
    }

    private void show(String query) {
        String words = plain(query);
        List<Entry> found = matches();
        if (!words.isEmpty()) {
            found = new ArrayList<>();
            for (Entry entry : entries) {
                if (found.size() < MOST_RESULTS && plain(entry.title + " " + entry.username + " " + entry.url).contains(words)) found.add(entry);
            }
        }
        list.removeAllViews();
        heading.setVisibility(found.isEmpty() ? View.VISIBLE : View.GONE);
        heading.setText(words.isEmpty() ? getString(R.string.autofill_none_for, placeName) : getString(R.string.autofill_no_results));
        for (Entry entry : found) {
            View row = getLayoutInflater().inflate(R.layout.autofill_entry, list, false);
            String title = entry.title.isEmpty() ? entry.url : entry.title;
            TextView tile = row.findViewById(R.id.entry_tile);
            tile.setText(title.isEmpty() ? "?" : title.substring(0, title.offsetByCodePoints(0, 1)).toUpperCase(Locale.getDefault()));
            ((GradientDrawable) tile.getBackground().mutate()).setColor(TILE_COLORS[Math.floorMod(title.hashCode(), TILE_COLORS.length)]);
            ((TextView) row.findViewById(R.id.entry_title)).setText(title);
            TextView username = row.findViewById(R.id.entry_username);
            username.setText(entry.username);
            username.setVisibility(entry.username.isEmpty() ? View.GONE : View.VISIBLE);
            row.setOnClickListener((view) -> choose(entry));
            list.addView(row);
        }
    }

    private static String plain(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).trim();
    }

    private void choose(Entry entry) {
        if (entry.match != Matcher.Match.NONE) {
            fill(entry);
            return;
        }
        // The usual sign of a fake page: the password belongs somewhere else.
        String host = Matcher.host(entry.url);
        String message = host.isEmpty() || !Matcher.appId(entry.url).isEmpty()
            ? getString(R.string.autofill_other_unknown, entry.title, placeName)
            : getString(R.string.autofill_other, host, placeName);
        new AlertDialog.Builder(this, R.style.AutofillDialog)
            .setTitle(R.string.autofill_other_title)
            .setMessage(message)
            .setNegativeButton(R.string.autofill_cancel, null)
            .setPositiveButton(R.string.autofill_use, (dialog, which) -> {
                store.link(place, entry.id);
                fill(entry);
            })
            .show();
    }

    private void fill(Entry entry) {
        Dataset.Builder dataset = new Dataset.Builder(PassVaultAutofillService.row(getPackageName(), entry.title, entry.username));
        boolean any = false;
        if (form.username != null && !entry.username.isEmpty()) {
            dataset.setValue(form.username, AutofillValue.forText(entry.username));
            any = true;
        }
        if (form.password != null && !entry.password.isEmpty()) {
            dataset.setValue(form.password, AutofillValue.forText(entry.password));
            any = true;
        }
        if (any) setResult(RESULT_OK, new Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset.build()));
        finish();
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Never leave an open list behind when the user goes elsewhere.
        if (open && !isFinishing()) finish();
    }
}
