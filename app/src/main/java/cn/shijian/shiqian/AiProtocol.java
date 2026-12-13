package cn.shijian.shiqian;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.net.URI;
import java.util.LinkedHashSet;
import java.util.Set;

/** Each saved base is the API version root, including its optional gateway prefix. */
final class AiProtocol {
    static boolean validBase(String base) {
        try {
            URI uri = URI.create(base);
            return base.length() <= 1000 && "https".equals(uri.getScheme()) && uri.getHost() != null
                    && uri.getPort() != 0 && uri.getPort() <= 65535 && uri.getRawUserInfo() == null
                    && uri.getRawQuery() == null && uri.getRawFragment() == null
                    && uri.getRawPath().endsWith("/v1") && uri.normalize().equals(uri);
        } catch (RuntimeException bad) { return false; }
    }

    static String path(String type) {
        switch (type) {
            case "models": return "/models";
            case "chat": return "/chat/completions";
            case "responses": return "/responses";
            default: throw new IllegalArgumentException();
        }
    }

    static JSONObject body(String type, String model, String prompt) throws JSONException {
        if (model.trim().isEmpty() || model.length() > 256 || prompt.trim().isEmpty() || prompt.length() > 16000)
            throw new IllegalArgumentException();
        JSONObject body = new JSONObject().put("model", model).put("stream", false);
        if ("responses".equals(type)) return body.put("input", prompt);
        return body.put("messages", new JSONArray().put(new JSONObject().put("role", "user").put("content", prompt)));
    }

    private static String text(JSONObject obj, String key) {
        return obj != null && obj.opt(key) instanceof String ? obj.optString(key) : "";
    }

    private static String content(JSONObject message, String kind) {
        if (message == null) return "";
        JSONArray parts = message.optJSONArray("content");
        if (parts == null) return text(message, "content");
        StringBuilder answer = new StringBuilder();
        for (int i = 0; i < parts.length(); i++) {
            JSONObject part = parts.optJSONObject(i);
            if (kind.equals(text(part, "type"))) answer.append(text(part, "text"));
        }
        return answer.toString();
    }

    static JSONObject parse(String type, JSONObject json) throws JSONException {
        JSONObject result = new JSONObject();
        if (!json.isNull("error")) return result.put("error", "服务返回错误，请核对配置和模型权限");
        if ("models".equals(type)) {
            JSONArray data = json.getJSONArray("data");
            Set<String> names = new LinkedHashSet<>();
            for (int i = 0; i < data.length(); i++) {
                String name = text(data.optJSONObject(i), "id").trim();
                if (!name.isEmpty() && name.length() <= 256) names.add(name);
            }
            if (names.isEmpty()) return result.put("error", "未获取到模型，可手动添加");
            return result.put("models", new JSONArray(names));
        }
        result.put("returned", text(json, "model"));
        JSONObject usage = json.optJSONObject("usage");
        if (usage != null) {
            JSONObject tokens = new JSONObject();
            for (String key : new String[]{"input_tokens", "output_tokens", "prompt_tokens", "completion_tokens", "total_tokens"}) {
                if (usage.opt(key) instanceof Number) tokens.put(key, usage.getLong(key));
            }
            if (tokens.length() > 0) result.put("usage", tokens);
        }
        StringBuilder answer = new StringBuilder();
        if ("responses".equals(type)) {
            answer.append(text(json, "output_text"));
            if (answer.length() == 0) {
                JSONArray output = json.optJSONArray("output");
                for (int i = 0; output != null && i < output.length(); i++) {
                    JSONObject item = output.optJSONObject(i);
                    if ("message".equals(text(item, "type"))) answer.append(content(item, "output_text"));
                }
            }
            String status = text(json, "status");
            if (!status.isEmpty() && !"completed".equals(status)) result.put("error", "回复未完成");
        } else {
            JSONArray choices = json.optJSONArray("choices");
            JSONObject first = choices == null ? null : choices.optJSONObject(0);
            if (first != null) answer.append(content(first.optJSONObject("message"), "text"));
        }
        if (answer.toString().trim().isEmpty()) result.put("error", "未收到文本回复，请检查协议或模型");
        return result.put("answer", answer.toString());
    }
}
