package com.barroso88.passvault.autofill;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.autofill.AutofillManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web part of the app turn filling on and off and hand over the logins. */
@CapacitorPlugin(name = "PassVaultAutofill")
public class AutofillPlugin extends Plugin {
    private AutofillManager manager() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? getContext().getSystemService(AutofillManager.class) : null;
    }

    private JSObject state() {
        AutofillManager manager = manager();
        VaultStore store = new VaultStore(getContext());
        JSObject state = new JSObject();
        state.put("supported", manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.isAutofillSupported());
        state.put("deviceSecure", store.deviceIsSecure());
        state.put("selected", manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.hasEnabledAutofillServices());
        state.put("owner", store.exists() ? store.owner() : "");
        return state;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(state());
    }

    /** Turns filling on for this account, or brings its copy up to date. */
    @PluginMethod
    public void save(PluginCall call) {
        String owner = call.getString("owner", "");
        JSArray entries = call.getArray("entries");
        if (owner == null || owner.isEmpty() || entries == null) {
            call.reject("missing data");
            return;
        }
        try {
            new VaultStore(getContext()).save(owner, entries.toString());
            call.resolve(state());
        } catch (Exception e) {
            call.reject("could not save", e);
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        new VaultStore(getContext()).clear();
        AutofillManager manager = manager();
        if (manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.hasEnabledAutofillServices()) manager.disableAutofillServices();
        call.resolve();
    }

    /** Android's own screen, where the user picks PassVault. */
    @PluginMethod
    public void choose(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("unsupported");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:" + getContext().getPackageName())));
        } catch (Exception e) {
            getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
        call.resolve();
    }
}
