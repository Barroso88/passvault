package com.barroso88.passvault.autofill;

import static com.barroso88.passvault.autofill.Matcher.Match.EXACT;
import static com.barroso88.passvault.autofill.Matcher.Match.LIKELY;
import static com.barroso88.passvault.autofill.Matcher.Match.NONE;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class MatcherTest {
    @Test public void sameSite() {
        assertEquals(EXACT, Matcher.forSite("https://www.seg-social.pt/entrar?x=1", "seg-social.pt", false));
        assertEquals(EXACT, Matcher.forSite("netflix.com", "www.netflix.com", false));
        assertEquals(LIKELY, Matcher.forSite("https://www.seg-social.pt", "app.seg-social.pt", false));
        assertEquals(LIKELY, Matcher.forSite("https://amazon.co.uk", "login.amazon.co.uk", false));
    }

    @Test public void otherSites() {
        assertEquals(NONE, Matcher.forSite("https://netflix.com", "netflix.com.evil.io", false));
        assertEquals(NONE, Matcher.forSite("https://netflix.com", "evilnetflix.com", false));
        assertEquals(NONE, Matcher.forSite("https://portaldasfinancas.gov.pt", "sns24.gov.pt", false));
        assertEquals(NONE, Matcher.forSite("https://a.co.uk", "b.co.uk", false));
        assertEquals(NONE, Matcher.forSite("https://meu.duckdns.org", "outro.duckdns.org", false));
        assertEquals(NONE, Matcher.forSite("https://me.github.io", "you.github.io", false));
        assertEquals(NONE, Matcher.forSite("http://192.168.1.1", "192.168.1.2", true));
        assertEquals(NONE, Matcher.forSite("", "netflix.com", false));
        assertEquals(NONE, Matcher.forSite("https://netflix.com", "", false));
        assertEquals(NONE, Matcher.forSite("https://netflix.com@evil.io", "netflix.com", false));
    }

    @Test public void insecurePages() {
        assertEquals(NONE, Matcher.forSite("https://netflix.com", "netflix.com", true));
        assertEquals(NONE, Matcher.forSite("netflix.com", "netflix.com", true));
        assertEquals(EXACT, Matcher.forSite("http://192.168.1.1", "192.168.1.1", true));
    }

    @Test public void apps() {
        assertEquals(EXACT, Matcher.forApp("android://abc==@com.netflix.mediaclient/", "com.netflix.mediaclient"));
        assertEquals(NONE, Matcher.forApp("android://abc==@com.netflix.mediaclient/", "com.netflix.other"));
        assertEquals(LIKELY, Matcher.forApp("https://www.netflix.com", "com.netflix.mediaclient"));
        assertEquals(LIKELY, Matcher.forApp("https://www.seg-social.pt", "pt.segsocial.mobile.segsocial"));
        assertEquals(NONE, Matcher.forApp("https://www.netflix.com", "com.evil.netflixlogin"));
        assertEquals(NONE, Matcher.forApp("https://android.com", "com.android.settings"));
        assertEquals(NONE, Matcher.forApp("", "com.netflix.mediaclient"));
    }
}
