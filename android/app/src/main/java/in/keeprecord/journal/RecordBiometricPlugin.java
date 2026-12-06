package in.keeprecord.journal;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

@CapacitorPlugin(name = "RecordBiometric")
public class RecordBiometricPlugin extends Plugin {

    @PluginMethod
    public void checkAvailability(PluginCall call) {
        int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        int result = BiometricManager.from(getContext()).canAuthenticate(authenticators);
        JSObject response = new JSObject();
        response.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
        response.put("reason", result);
        call.resolve(response);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        if (!(getActivity() instanceof FragmentActivity)) {
            call.reject("Biometric authentication is unavailable in this activity.");
            return;
        }
        FragmentActivity activity = (FragmentActivity) getActivity();
        int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        int availability = BiometricManager.from(getContext()).canAuthenticate(authenticators);
        if (availability != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject("Set up fingerprint or a secure screen lock on your phone first.");
            return;
        }
        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(activity,
                ContextCompat.getMainExecutor(activity),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        JSObject response = new JSObject();
                        response.put("authenticated", true);
                        call.resolve(response);
                    }
                    @Override
                    public void onAuthenticationError(int errorCode, CharSequence errString) {
                        call.reject(errString == null ? "Authentication cancelled." : errString.toString());
                    }
                    @Override
                    public void onAuthenticationFailed() {
                        // The system prompt remains open so the user can retry.
                    }
                });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Unlock RECORD")
                .setSubtitle("Verify your identity to open your trading journal")
                .setAllowedAuthenticators(authenticators)
                .build();
            prompt.authenticate(info);
        });
    }
}
