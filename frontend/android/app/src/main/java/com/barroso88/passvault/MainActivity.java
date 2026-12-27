package com.barroso88.passvault;

import android.os.Bundle;
import com.barroso88.passvault.autofill.AutofillPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AutofillPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
