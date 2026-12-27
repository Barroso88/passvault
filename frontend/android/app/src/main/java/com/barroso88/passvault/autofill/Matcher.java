package com.barroso88.passvault.autofill;

import java.net.URI;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Decides which saved entries belong to the site or app that shows a login form. */
final class Matcher {
    /** NONE: only found by searching. LIKELY: listed, needs a tap. EXACT: may be filled at once. */
    enum Match { NONE, LIKELY, EXACT }

    private static final Set<String> SECOND_LEVELS = new HashSet<>(Arrays.asList(
        "com", "co", "gov", "gob", "gouv", "gv", "org", "net", "edu", "ac", "mil", "nom", "or", "ne", "go", "ltd", "plc", "nhs"));

    // Different people own the addresses under these, so a shared ending means nothing.
    private static final Set<String> SHARED_HOSTS = new HashSet<>(Arrays.asList(
        "github.io", "gitlab.io", "pages.dev", "workers.dev", "vercel.app", "netlify.app", "web.app", "firebaseapp.com", "herokuapp.com",
        "onrender.com", "fly.dev", "azurewebsites.net", "cloudfront.net", "amazonaws.com", "appspot.com", "run.app", "blogspot.com",
        "wordpress.com", "wixsite.com", "weebly.com", "tumblr.com", "myshopify.com", "duckdns.org", "ddns.net", "no-ip.org", "hopto.org",
        "zapto.org", "dyndns.org", "synology.me", "myqnapcloud.com", "ngrok.io", "ngrok-free.app", "trycloudflare.com", "nabu.casa",
        "sapo.pt", "webnode.pt", "webnode.page", "glitch.me", "repl.co", "replit.app", "surge.sh", "translate.goog"));

    // Parts of app ids that say nothing about who made the app.
    private static final Set<String> GENERIC_PARTS = new HashSet<>(Arrays.asList(
        "com", "org", "net", "app", "apps", "android", "mobile", "client", "main", "prod", "release", "google", "gov", "www", "web", "login"));

    private Matcher() {}

    static String host(String address) {
        if (address == null) return "";
        String text = address.trim();
        if (text.isEmpty()) return "";
        if (!text.matches("(?i)^[a-z][a-z0-9+.-]*://.*")) text = "https://" + text;
        try {
            String host = new URI(text.replaceAll("[?#].*$", "").replace(" ", "%20")).getHost();
            return host == null ? "" : host.toLowerCase(Locale.ROOT).replaceAll("\\.$", "").replaceAll("^www\\.", "");
        } catch (Exception e) {
            return "";
        }
    }

    static boolean isHttp(String address) {
        return address != null && address.trim().toLowerCase(Locale.ROOT).startsWith("http://");
    }

    /** App id of an "android://...@com.netflix.mediaclient/" address, or empty. */
    static String appId(String address) {
        String text = address == null ? "" : address.trim();
        if (!text.matches("(?i)^android(app)?://.*")) return "";
        text = text.replaceFirst("(?i)^android(app)?://", "");
        text = text.substring(text.lastIndexOf('@') + 1);
        return text.replaceAll("/.*$", "");
    }

    static String site(String host) {
        String[] parts = host.split("\\.");
        if (parts.length < 2 || host.matches("[\\d.]+")) return host;
        boolean shared = parts.length > 2 && parts[parts.length - 1].length() == 2 && SECOND_LEVELS.contains(parts[parts.length - 2]);
        int from = Math.max(0, parts.length - (shared ? 3 : 2));
        return String.join(".", Arrays.copyOfRange(parts, from, parts.length));
    }

    /** `insecure` is true for a page without https. */
    static Match forSite(String entryUrl, String pageHost, boolean insecure) {
        String page = host(pageHost);
        if (page.isEmpty() || !appId(entryUrl).isEmpty()) return Match.NONE;
        String entry = host(entryUrl);
        if (entry.isEmpty()) return Match.NONE;
        // Never offer a password of a secure site to an unprotected copy of it.
        if (insecure && page.contains(".") && !isHttp(entryUrl)) return Match.NONE;
        if (entry.equals(page)) return Match.EXACT;
        String site = site(entry);
        if (!site.contains(".") || site.matches("[\\d.]+") || SHARED_HOSTS.contains(site) || !site.equals(site(page))) return Match.NONE;
        return Match.LIKELY;
    }

    static Match forApp(String entryUrl, String packageName) {
        if (packageName == null || packageName.isEmpty()) return Match.NONE;
        String appId = appId(entryUrl);
        if (!appId.isEmpty()) return appId.equals(packageName) ? Match.EXACT : Match.NONE;
        String host = host(entryUrl);
        String site = site(host);
        if (!site.contains(".") || site.matches("[\\d.]+") || SHARED_HOSTS.contains(site)) return Match.NONE;
        // An app id is only a hint of who made the app, so this always needs a tap.
        String name = site.substring(0, site.indexOf('.')).replaceAll("[^a-z0-9]", "");
        if (name.length() < 3 || GENERIC_PARTS.contains(name)) return Match.NONE;
        for (String part : packageName.toLowerCase(Locale.ROOT).split("\\.")) {
            if (part.replaceAll("[^a-z0-9]", "").equals(name)) return Match.LIKELY;
        }
        return Match.NONE;
    }
}
