package com.barroso88.passvault.autofill;

import static com.barroso88.passvault.autofill.Fields.Kind.*;
import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import org.junit.Test;

public class FieldsTest {
    private static Fields.Kind web(String type, String autocomplete, String names) { return Fields.classify(null, 0, type, autocomplete, names); }
    private static Fields.Kind app(int inputType, String names, String... hints) { return Fields.classify(hints, inputType, null, null, names); }

    @Test public void webBoxes() {
        assertEquals(PASSWORD, web("password", "", "pwd"));
        assertEquals(PASSWORD, web("password", "current-password", ""));
        assertEquals(NONE, web("password", "new-password", ""));
        assertEquals(USERNAME, web("text", "username", ""));
        assertEquals(USERNAME, web("text", "", "NIF"));
        assertEquals(USERNAME, web("email", "", ""));
        assertEquals(TEXT, web("text", "", "field1"));
        assertEquals(NONE, web("text", "one-time-code", "code"));
        assertEquals(NONE, web("search", "", "q"));
        assertEquals(NONE, web("password", "cc-csc", "cvv"));
    }

    @Test public void appBoxes() {
        assertEquals(PASSWORD, app(0x81, "input2"));
        assertEquals(PASSWORD, app(0x12, "pin"));
        assertEquals(USERNAME, app(0x21, "x"));
        assertEquals(TEXT, app(0x91, "comment"));
        assertEquals(PASSWORD, app(0x91, "password_field"));
        assertEquals(PASSWORD, app(0x1, "x", "password"));
        assertEquals(NONE, app(0x81, "x", "newPassword"));
        assertEquals(NONE, app(0, "x"));
    }

    @Test public void picksTheLogin() {
        assertArrayEquals(new int[] {0, 1}, Fields.pick(Arrays.asList(USERNAME, PASSWORD), 0));
        assertArrayEquals(new int[] {1, 2}, Fields.pick(Arrays.asList(NONE, TEXT, PASSWORD), 2));
        assertArrayEquals(new int[] {0, 2}, Fields.pick(Arrays.asList(USERNAME, TEXT, PASSWORD), 0));
        assertArrayEquals(new int[] {-1, 0}, Fields.pick(Arrays.asList(PASSWORD), 0));
        assertArrayEquals(new int[] {0, -1}, Fields.pick(Arrays.asList(USERNAME), 0));
        assertNull(Fields.pick(Arrays.asList(TEXT, NONE), 0));
        // Android asks once per screen, often while another box has the focus.
        assertArrayEquals(new int[] {1, 2}, Fields.pick(Arrays.asList(TEXT, USERNAME, PASSWORD), 0));
        assertArrayEquals(new int[] {1, -1}, Fields.pick(Arrays.asList(NONE, USERNAME), 0));
    }
}
