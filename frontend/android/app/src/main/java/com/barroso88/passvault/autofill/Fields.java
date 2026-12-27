package com.barroso88.passvault.autofill;

import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** Works out what each box of a form is for, and which two belong to a login. */
final class Fields {
    /** TEXT is a box that may hold the user name when it sits right before a password. */
    enum Kind { NONE, TEXT, USERNAME, PASSWORD }

    private static final Pattern NOT_LOGIN = Pattern.compile("otp|one.?time|2fa|totp|captcha|search|pesquis|buscar|cvv|cvc|csc|card.?n|cc-|credit|iban|new.?pass|nova.?pass|confirm|repeat|repetir|sms|verification|codigo");
    private static final Pattern PASSWORD = Pattern.compile("passw|palavra.?passe|contrase|senha|passcode");
    private static final Pattern USERNAME = Pattern.compile("user|utilizador|usuario|login|e-?mail|\\bnif\\b|\\bniss\\b|contribuinte|identifier");

    private static final int CLASS_TEXT = 1, CLASS_NUMBER = 2, CLASS_PHONE = 3;

    private Fields() {}

    static Kind classify(String[] hints, int inputType, String htmlType, String autocomplete, String names) {
        String declared = lower((hints == null ? "" : String.join(" ", hints)) + " " + (autocomplete == null ? "" : autocomplete));
        String words = lower(names);
        if (NOT_LOGIN.matcher(declared).find()) return Kind.NONE;
        if (declared.contains("password")) return Kind.PASSWORD;
        if (declared.contains("username") || declared.contains("email")) return Kind.USERNAME;
        if (NOT_LOGIN.matcher(words).find()) return Kind.NONE;

        if (htmlType != null) {
            switch (lower(htmlType)) {
                case "password": return Kind.PASSWORD;
                case "email": return Kind.USERNAME;
                case "": case "text": case "tel": case "number": return USERNAME.matcher(words).find() ? Kind.USERNAME : Kind.TEXT;
                default: return Kind.NONE;
            }
        }

        int type = inputType & 0x0f;
        int variation = inputType & 0xff0;
        if (type == CLASS_TEXT && (variation == 0x80 || variation == 0xe0)) return Kind.PASSWORD;
        if (type == CLASS_NUMBER && variation == 0x10) return Kind.PASSWORD;
        // "Visible password" is also used for plain text without suggestions, so the name decides.
        if (type == CLASS_TEXT && variation == 0x90 && PASSWORD.matcher(words).find()) return Kind.PASSWORD;
        if (type == CLASS_TEXT && (variation == 0x20 || variation == 0xd0)) return Kind.USERNAME;
        if (type != CLASS_TEXT && type != CLASS_NUMBER && type != CLASS_PHONE) return Kind.NONE;
        return USERNAME.matcher(words).find() ? Kind.USERNAME : Kind.TEXT;
    }

    /** Positions of the user name and the password (-1 when missing), or null when this is no login. */
    static int[] pick(List<Kind> kinds, int focused) {
        int password = focused >= 0 && kinds.get(focused) == Kind.PASSWORD ? focused : kinds.indexOf(Kind.PASSWORD);
        int username = -1;
        for (int i = password - 1; i >= 0 && username < 0; i--) if (kinds.get(i) == Kind.USERNAME) username = i;
        if (username < 0 && password > 0 && kinds.get(password - 1) == Kind.TEXT) username = password - 1;
        if (password < 0) username = focused >= 0 && kinds.get(focused) == Kind.USERNAME ? focused : kinds.indexOf(Kind.USERNAME);
        if (password < 0 && username < 0) return null;
        return new int[] { username, password };
    }

    private static String lower(String value) {
        return value == null ? "" : value.toLowerCase(Locale.ROOT);
    }
}
