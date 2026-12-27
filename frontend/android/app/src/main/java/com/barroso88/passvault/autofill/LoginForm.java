package com.barroso88.passvault.autofill;

import android.app.assist.AssistStructure;
import android.app.assist.AssistStructure.ViewNode;
import android.os.Build;
import android.util.Pair;
import android.view.View;
import android.view.autofill.AutofillId;
import androidx.annotation.RequiresApi;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** The login boxes on screen, and the site or app that they belong to. */
@RequiresApi(Build.VERSION_CODES.O)
final class LoginForm {
    // Any app can claim to show any site, so the address is believed only when it comes from a browser.
    private static final Set<String> BROWSERS = new HashSet<>(Arrays.asList(
        "com.android.chrome", "com.chrome.beta", "com.chrome.dev", "com.chrome.canary", "org.chromium.chrome",
        "com.sec.android.app.sbrowser", "com.sec.android.app.sbrowser.beta", "org.mozilla.firefox", "org.mozilla.firefox_beta",
        "org.mozilla.fenix", "org.mozilla.focus", "com.microsoft.emmx", "com.brave.browser", "com.opera.browser", "com.opera.mini.native",
        "com.vivaldi.browser", "com.duckduckgo.mobile.android", "com.ecosia.android", "com.kiwibrowser.browser", "com.google.android.googlequicksearchbox"));

    final AutofillId username;
    final AutofillId password;
    final String packageName;
    /** Empty for an app. */
    final String webHost;
    final boolean insecure;

    private LoginForm(AutofillId username, AutofillId password, String packageName, String webHost, boolean insecure) {
        this.username = username;
        this.password = password;
        this.packageName = packageName;
        this.webHost = webHost;
        this.insecure = insecure;
    }

    private static final class Field {
        AutofillId id;
        Fields.Kind kind;
        String domain;
        String scheme;
        boolean focused;
    }

    static LoginForm find(AssistStructure structure, String ownPackage) {
        if (structure == null || structure.getActivityComponent() == null) return null;
        String packageName = structure.getActivityComponent().getPackageName();
        if (packageName.equals(ownPackage) || packageName.equals("android") || packageName.equals("com.android.systemui")) return null;

        List<Field> all = new ArrayList<>();
        for (int i = 0; i < structure.getWindowNodeCount(); i++) collect(structure.getWindowNodeAt(i).getRootViewNode(), "", "", all);
        Field lead = null;
        for (Field field : all) if (field.focused && (field.kind == Fields.Kind.PASSWORD || field.kind == Fields.Kind.USERNAME)) lead = field;
        for (Field field : all) if (lead == null && field.kind == Fields.Kind.PASSWORD) lead = field;
        for (Field field : all) if (lead == null && field.kind == Fields.Kind.USERNAME) lead = field;
        if (lead == null) return null;

        // A page can hold frames of other sites: only boxes of the same site are filled together.
        List<Field> fields = new ArrayList<>();
        List<Fields.Kind> kinds = new ArrayList<>();
        for (Field field : all) {
            if (!field.domain.equals(lead.domain) || !field.scheme.equals(lead.scheme)) continue;
            fields.add(field);
            kinds.add(field.kind);
        }
        int[] login = Fields.pick(kinds, lead.focused ? fields.indexOf(lead) : -1);
        if (login == null) return null;

        boolean browser = BROWSERS.contains(packageName);
        if (browser && lead.domain.isEmpty()) return null;
        return new LoginForm(
            login[0] < 0 ? null : fields.get(login[0]).id,
            login[1] < 0 ? null : fields.get(login[1]).id,
            packageName, browser ? Matcher.host(lead.domain) : "", browser && lead.scheme.equals("http"));
    }

    private static void collect(ViewNode node, String domain, String scheme, List<Field> out) {
        if (node == null || node.getVisibility() != View.VISIBLE) return;
        if (node.getWebDomain() != null && !node.getWebDomain().isEmpty()) {
            domain = node.getWebDomain();
            String own = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? node.getWebScheme() : null;
            scheme = own == null ? "" : own;
        }
        if (node.getAutofillId() != null && node.getAutofillType() == View.AUTOFILL_TYPE_TEXT) {
            Field field = new Field();
            field.id = node.getAutofillId();
            field.domain = domain;
            field.scheme = scheme;
            field.focused = node.isFocused();
            field.kind = kindOf(node);
            out.add(field);
        }
        for (int i = 0; i < node.getChildCount(); i++) collect(node.getChildAt(i), domain, scheme, out);
    }

    private static Fields.Kind kindOf(ViewNode node) {
        String htmlType = null;
        String autocomplete = null;
        StringBuilder names = new StringBuilder();
        names.append(node.getIdEntry()).append(' ').append(node.getHint()).append(' ');
        if (node.getHtmlInfo() != null && "input".equalsIgnoreCase(node.getHtmlInfo().getTag())) {
            htmlType = "";
            if (node.getHtmlInfo().getAttributes() != null) {
                for (Pair<String, String> attribute : node.getHtmlInfo().getAttributes()) {
                    if (attribute.first == null || attribute.second == null) continue;
                    switch (attribute.first.toLowerCase()) {
                        case "type": htmlType = attribute.second; break;
                        case "autocomplete": autocomplete = attribute.second; break;
                        case "name": case "id": case "label": case "placeholder": names.append(attribute.second).append(' '); break;
                        default: break;
                    }
                }
            }
        }
        return Fields.classify(node.getAutofillHints(), node.getInputType(), htmlType, autocomplete, names.toString());
    }
}
