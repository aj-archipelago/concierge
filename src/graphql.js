import { ApolloClient, gql, InMemoryCache } from "@apollo/client";
import { GraphQLWsLink } from "@apollo/client/link/subscriptions";
import { createClient } from "graphql-ws";
import { split, HttpLink, from } from "@apollo/client";
import { onError } from "@apollo/client/link/error";
import { getMainDefinition } from "@apollo/client/utilities";
import config from "../config";
import { triggerAuthRefresh, checkAuthHeaders } from "./utils/auth";
import { getRunWorkspacePromptQuery } from "./utils/runWorkspacePromptQuery";

const CORTEX_GRAPHQL_API_URL =
    process.env.CORTEX_GRAPHQL_API_URL || "http://localhost:4000/graphql";

// Track authentication state for GraphQL
let isGraphQLRefreshing = false;

const isExpectedConnectionFailure = (networkError) => {
    const message = String(networkError?.message || "").toLowerCase();
    const causeCode = String(networkError?.cause?.code || "").toLowerCase();
    const nestedCauseCode = String(
        networkError?.cause?.errors?.[0]?.code || "",
    ).toLowerCase();

    return (
        networkError?.statusCode === 0 ||
        message.includes("econnrefused") ||
        message.includes("fetch failed") ||
        causeCode === "econnrefused" ||
        nestedCauseCode === "econnrefused"
    );
};

const getClient = (serverUrl, useBlueGraphQL, options = {}) => {
    const { suppressNetworkErrors = false } = options;
    let graphqlEndpoint;
    if (serverUrl) {
        graphqlEndpoint = config.endpoints.graphql(serverUrl, useBlueGraphQL);
    } else {
        graphqlEndpoint = CORTEX_GRAPHQL_API_URL;
    }

    const httpLink = new HttpLink({
        uri: graphqlEndpoint,
        ...(options.fetch ? { fetch: options.fetch } : {}),
    });

    const wsLink = new GraphQLWsLink(
        createClient({
            // Keep quiet subscriptions open while the model or a tool is working.
            keepAlive: 30_000,
            url: graphqlEndpoint
                .replace("http", "ws")
                .replace(/\/graphql(-blue)?$/, (match) =>
                    serverUrl ? `${match}-ws` : match,
                ),
        }),
    );

    // Add error handling link for authentication errors
    const errorLink = onError(
        ({ networkError, graphQLErrors, operation, forward }) => {
            // Skip auth error handling for auth-related endpoints
            if (
                operation.operationName?.includes("auth") ||
                operation.operationName?.includes("Auth") ||
                operation.operationName?.includes("login")
            ) {
                return;
            }

            // Handle 401 Unauthorized errors
            if (networkError && networkError.statusCode === 401) {
                if (!isGraphQLRefreshing) {
                    isGraphQLRefreshing = true;

                    (async () => {
                        try {
                            // Check if we need to refresh auth
                            const isAuthenticated = await checkAuthHeaders();
                            if (!isAuthenticated) {
                                await triggerAuthRefresh();
                            }
                        } catch (error) {
                            console.error("GraphQL auth refresh error:", error);
                        } finally {
                            isGraphQLRefreshing = false;
                        }
                    })();
                }
            }

            // Handle other network errors
            if (networkError) {
                if (
                    suppressNetworkErrors &&
                    isExpectedConnectionFailure(networkError)
                ) {
                    return;
                }

                console.error("GraphQL network error:", networkError);
                // Don't retry connection refused errors - they indicate the service is down
                if (isExpectedConnectionFailure(networkError)) {
                    return;
                }
            }

            // Handle GraphQL errors
            if (graphQLErrors) {
                graphQLErrors.forEach(({ message, locations, path }) => {
                    console.error(
                        `GraphQL error: Message: ${message}, Location: ${locations}, Path: ${path}`,
                    );
                });
            }
        },
    );

    const splitLink = split(
        ({ query }) => {
            const definition = getMainDefinition(query);
            return (
                definition.kind === "OperationDefinition" &&
                definition.operation === "subscription"
            );
        },
        wsLink,
        httpLink,
    );

    return new ApolloClient({
        link: from([errorLink, splitLink]),
        cache: new InMemoryCache(),
        defaultOptions: {
            watchQuery: {
                errorPolicy: "all",
            },
            query: {
                errorPolicy: "all",
            },
        },
    });
};

const SUMMARY = gql`
    query Summary($text: String!, $async: Boolean, $targetLength: Int) {
        summary(text: $text, async: $async, targetLength: $targetLength) {
            result
        }
    }
`;

const SUMMARIZE_TURBO = gql`
    query SummarizeTurbo($text: String!, $targetLength: Int) {
        summarize_turbo(text: $text, targetLength: $targetLength) {
            result
        }
    }
`;

const SELECT_SERVICES = gql`
    query SelectServices($text: String!, $async: Boolean) {
        select_services(text: $text, async: $async) {
            result
        }
    }
`;

const SELECT_EXTENSION = gql`
    query SelectExtension($text: String!, $async: Boolean) {
        select_extension(text: $text, async: $async) {
            result
        }
    }
`;

const VISION = gql`
    query ($text: String, $chatHistory: [MultiMessage]) {
        vision(text: $text, chatHistory: $chatHistory) {
            result
            contextId
        }
    }
`;

const SYS_READ_MEMORY = gql`
    query SysReadMemory(
        $contextId: String!
        $contextKey: String
        $section: String
        $entityId: String
    ) {
        sys_read_memory(
            includeRevision: true
            contextId: $contextId
            contextKey: $contextKey
            section: $section
            entityId: $entityId
        ) {
            result
            errors
        }
    }
`;

const SYS_SAVE_MEMORY = gql`
    mutation SysSaveMemory(
        $aiMemory: String!
        $expectedRevision: String
        $contextId: String!
        $contextKey: String
        $section: String
        $entityId: String
    ) {
        sys_save_memory(
            aiMemory: $aiMemory
            expectedRevision: $expectedRevision
            contextId: $contextId
            contextKey: $contextKey
            section: $section
            entityId: $entityId
        ) {
            result
            errors
        }
    }
`;

const CHAT_TITLE = gql`
    query Chat_title(
        $text: String
        $title: String
        $chatHistory: [MultiMessage]
    ) {
        chat_title(text: $text, title: $title, chatHistory: $chatHistory) {
            result
        }
    }
`;

const SYS_ENTITY_AGENT = gql`
    query StartAgent(
        $chatHistory: [MultiMessage]!
        $fileAccessPlan: [FileAccessTargetInput]
        $agentContext: String
        $contextId: String
        $contextKey: String
        $text: String
        $aiName: String
        $aiMemorySelfModify: Boolean
        $title: String
        $stream: Boolean
        $entityId: String
        $chatId: String
        $reasoningEffort: String
        $model: String
        $userInfo: String
        $clientSideTools: String
        $agentToolsToken: String
        $mcpConfig: String
        $mcpAvailableServers: String
    ) {
        sys_entity_agent(
            chatHistory: $chatHistory
            fileAccessPlan: $fileAccessPlan
            agentContext: $agentContext
            contextId: $contextId
            contextKey: $contextKey
            text: $text
            aiName: $aiName
            aiMemorySelfModify: $aiMemorySelfModify
            title: $title
            stream: $stream
            entityId: $entityId
            chatId: $chatId
            reasoningEffort: $reasoningEffort
            model: $model
            userInfo: $userInfo
            clientSideTools: $clientSideTools
            agentToolsToken: $agentToolsToken
            mcpConfig: $mcpConfig
            mcpAvailableServers: $mcpAvailableServers
        ) {
            result
            contextId
            tool
            warnings
            errors
        }
    }
`;

const SOURCE_QA = gql`
    query SourceQa(
        $text: String!
        $contextInfo: String
        $language: String
        $maxSearchResults: Int
        $maxRefinementRounds: Int
        $searchInternet: Boolean
        $maxInternetResults: Int
        $followUpQuestionCount: Int
        $skipAnswerSynthesis: Boolean
        $stream: Boolean
    ) {
        source_qa(
            text: $text
            contextInfo: $contextInfo
            language: $language
            maxSearchResults: $maxSearchResults
            maxRefinementRounds: $maxRefinementRounds
            searchInternet: $searchInternet
            maxInternetResults: $maxInternetResults
            followUpQuestionCount: $followUpQuestionCount
            skipAnswerSynthesis: $skipAnswerSynthesis
            stream: $stream
        ) {
            result
            resultData
            tool
            warnings
            errors
        }
    }
`;

const SOURCE_QA_INITIAL_QUESTIONS = gql`
    query SourceQaInitialQuestions(
        $language: String
        $prewarmAnswers: Boolean
    ) {
        source_qa_initial_questions(
            language: $language
            prewarmAnswers: $prewarmAnswers
        ) {
            result
            warnings
            errors
        }
    }
`;

const SYS_ENTITY_UPDATE = gql`
    query Sys_entity_update(
        $entityId: String!
        $contextId: String!
        $name: String
        $secrets: String
        $reasoningEffort: String
    ) {
        sys_entity_update(
            entityId: $entityId
            contextId: $contextId
            name: $name
            secrets: $secrets
            reasoningEffort: $reasoningEffort
        ) {
            result
        }
    }
`;

const EXPAND_STORY = gql`
    query ExpandStory($text: String) {
        expand_story(text: $text) {
            result
        }
    }
`;

const HASHTAGS = gql`
    query Hashtags($text: String!) {
        hashtags(text: $text) {
            result
        }
    }
`;

const HEADLINE = gql`
    query Headline(
        $text: String!
        $seoOptimized: Boolean
        $count: Int
        $targetLength: Int
    ) {
        headline(
            text: $text
            seoOptimized: $seoOptimized
            count: $count
            targetLength: $targetLength
        ) {
            result
            debug
        }
    }
`;

const FORMAT_PARAGRAPH_TURBO = gql`
    query FormatParaghraphTurbo($text: String!, $async: Boolean) {
        format_paragraph_turbo(text: $text, async: $async) {
            result
        }
    }
`;

const GRAMMAR = gql`
    query Grammar($text: String!, $async: Boolean) {
        grammar(text: $text, async: $async) {
            result
        }
    }
`;

const GRAMMAR_AR = gql`
    query GrammarAr($text: String!, $async: Boolean) {
        grammar_ar(text: $text, async: $async) {
            result
        }
    }
`;

const STYLE_GUIDE = gql`
    query StyleGuide($text: String!, $async: Boolean) {
        styleguide(text: $text, async: $async) {
            result
        }
    }
`;

const SPELLING = gql`
    query Spelling($text: String!, $async: Boolean) {
        spelling(text: $text, async: $async) {
            result
        }
    }
`;

const PARAPHRASE = gql`
    query Paraphrase($text: String!, $async: Boolean) {
        paraphrase(text: $text, async: $async) {
            result
        }
    }
`;

const TOPICS = gql`
    query Topics(
        $text: String!
        $topics: String
        $count: Int
        $async: Boolean
    ) {
        topics(text: $text, topics: $topics, count: $count, async: $async) {
            result
        }
    }
`;

const KEYWORDS = gql`
    query Keywords($text: String!, $async: Boolean) {
        keywords(text: $text, async: $async) {
            result
        }
    }
`;

const TAGS = gql`
    query Tags($text: String!, $tags: String, $async: Boolean) {
        tags(text: $text, tags: $tags, async: $async) {
            result
        }
    }
`;

const TRANSCRIBE = gql`
    query Transcribe(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
    ) {
        transcribe(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
        ) {
            result
        }
    }
`;

const TRANSCRIBE_GEMINI = gql`
    query TranscribeGemini(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_gemini(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_MAI_15 = gql`
    query TranscribeMai15(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_mai_15(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_MAI_2 = gql`
    query TranscribeMai2(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_mai_2(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_GEMINI_35 = gql`
    query TranscribeGemini35(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_gemini_35(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_SCRIBE_V2 = gql`
    query TranscribeScribeV2(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_scribe_v2(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_XAI_GEMINI = gql`
    query TranscribeXaiGemini(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_xai_gemini(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_XAI = gql`
    query TranscribeXai(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
        $contextId: String
    ) {
        transcribe_xai(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
            contextId: $contextId
        ) {
            result
        }
    }
`;

const TRANSCRIBE_NEURALSPACE = gql`
    query TranscribeNeuralSpace(
        $file: String!
        $text: String
        $language: String
        $wordTimestamped: Boolean
        $maxLineCount: Int
        $maxLineWidth: Int
        $maxWordsPerLine: Int
        $highlightWords: Boolean
        $responseFormat: String
        $async: Boolean
    ) {
        transcribe_neuralspace(
            file: $file
            text: $text
            language: $language
            wordTimestamped: $wordTimestamped
            maxLineCount: $maxLineCount
            maxLineWidth: $maxLineWidth
            maxWordsPerLine: $maxWordsPerLine
            highlightWords: $highlightWords
            responseFormat: $responseFormat
            async: $async
        ) {
            result
        }
    }
`;

const TRANSLATE_SUBTITLE = gql`
    query TranslateSubtitle(
        $text: String
        $to: String
        $async: Boolean
        $format: String
    ) {
        translate_subtitle(
            text: $text
            to: $to
            async: $async
            format: $format
        ) {
            result
        }
    }
`;

const TRANSLATE = gql`
    query Translate($text: String!, $to: String!, $model: String) {
        translate(text: $text, to: $to, model: $model) {
            result
        }
    }
`;

const TRANSLATE_CONTEXT = gql`
    query TranslateContext($text: String!, $to: String!) {
        translate_context(text: $text, to: $to) {
            result
        }
    }
`;

const TRANSLATE_AZURE = gql`
    query TranslateAzure($text: String!, $to: String!) {
        translate_azure(text: $text, to: $to) {
            result
        }
    }
`;

const TRANSLATE_GOOGLE_LLM = gql`
    query TranslateGoogleLlm($text: String!, $to: String!) {
        translate_google_llm(text: $text, to: $to) {
            result
            errors
        }
    }
`;

const ENTITIES = gql`
    query Entities($text: String!, $async: Boolean) {
        entities(text: $text, async: $async) {
            result {
                name
                definition
            }
        }
    }
`;

const REQUEST_PROGRESS = gql`
    subscription RequestProgress($requestIds: [String!]) {
        requestProgress(requestIds: $requestIds) {
            data
            progress
            info
            error
        }
    }
`;

const CANCEL_REQUEST = gql`
    mutation CancelRequest($requestId: String!) {
        cancelRequest(requestId: $requestId)
    }
`;

const SUBMIT_CLIENT_TOOL_RESULT = gql`
    mutation SubmitClientToolResult(
        $requestId: String!
        $toolCallbackId: String!
        $executionId: String
        $result: String!
        $success: Boolean!
    ) {
        submitClientToolResult(
            requestId: $requestId
            toolCallbackId: $toolCallbackId
            executionId: $executionId
            result: $result
            success: $success
        )
    }
`;

const CLIENT_TOOL_HEARTBEAT = gql`
    mutation ClientToolHeartbeat(
        $requestId: String!
        $toolCallbackId: String!
        $executionId: String
    ) {
        clientToolHeartbeat(
            requestId: $requestId
            toolCallbackId: $toolCallbackId
            executionId: $executionId
        )
    }
`;

const INJECT_AGENT_MESSAGE = gql`
    mutation InjectAgentMessage(
        $requestId: String!
        $message: String!
        $messageId: String
    ) {
        injectAgentMessage(
            requestId: $requestId
            message: $message
            messageId: $messageId
        )
    }
`;

const HIGHLIGHTS = gql`
    query Highlights($text: String!) {
        highlights(text: $text) {
            result
        }
    }
`;

const REMOVE_CONTENT = gql`
    query RemoveContent($text: String!, $content: String!) {
        remove_content(text: $text, content: $content) {
            result
        }
    }
`;

const TIMELINE = gql`
    query Timeline($text: String!) {
        timeline(text: $text) {
            result
        }
    }
`;

const HEADLINE_CUSTOM = gql`
    query HeadlineCustom(
        $text: String!
        $idea: String
        $style: String
        $keywords: [String]
        $count: Int
        $targetLength: Int
    ) {
        headline_custom(
            text: $text
            idea: $idea
            style: $style
            keywords: $keywords
            count: $count
            targetLength: $targetLength
        ) {
            result
            debug
        }
    }
`;

const SUBHEAD = gql`
    query Subhead(
        $text: String!
        $headline: String
        $count: Int
        $targetLength: Int
    ) {
        subhead(
            text: $text
            headline: $headline
            count: $count
            targetLength: $targetLength
        ) {
            result
            debug
        }
    }
`;

const STORY_ANGLES = gql`
    query StoryAngles($text: String!) {
        story_angles(text: $text) {
            result
        }
    }
`;

const IMAGE = gql`
    query Image($text: String!, $async: Boolean) {
        image(text: $text, async: $async) {
            result
        }
    }
`;

const IMAGE_FLUX = gql`
    query ImageFlux(
        $text: String!
        $model: String
        $async: Boolean
        $input_image: String
        $input_image_2: String
        $input_images: [String]
        $aspectRatio: String
        $resolution: String
        $output_format: String
        $output_quality: Int
        $safety_tolerance: Int
    ) {
        image_flux(
            text: $text
            model: $model
            async: $async
            input_image: $input_image
            input_image_2: $input_image_2
            input_images: $input_images
            aspectRatio: $aspectRatio
            resolution: $resolution
            output_format: $output_format
            output_quality: $output_quality
            safety_tolerance: $safety_tolerance
        ) {
            result
        }
    }
`;

const IMAGE_GEMINI_25 = gql`
    query ImageGemini25(
        $text: String!
        $async: Boolean
        $input_image: String
        $input_image_2: String
        $input_image_3: String
        $optimizePrompt: Boolean
    ) {
        image_gemini_25(
            text: $text
            async: $async
            input_image: $input_image
            input_image_2: $input_image_2
            input_image_3: $input_image_3
            optimizePrompt: $optimizePrompt
        ) {
            result
            resultData
        }
    }
`;

const IMAGE_GEMINI_31 = gql`
    query ImageGemini31(
        $text: String!
        $async: Boolean
        $input_image: String
        $input_image_2: String
        $input_image_3: String
        $input_image_4: String
        $input_image_5: String
        $input_image_6: String
        $input_image_7: String
        $input_image_8: String
        $input_image_9: String
        $input_image_10: String
        $input_image_11: String
        $input_image_12: String
        $input_image_13: String
        $input_image_14: String
        $optimizePrompt: Boolean
        $aspectRatio: String
        $image_size: String
    ) {
        image_gemini_31(
            text: $text
            async: $async
            input_image: $input_image
            input_image_2: $input_image_2
            input_image_3: $input_image_3
            input_image_4: $input_image_4
            input_image_5: $input_image_5
            input_image_6: $input_image_6
            input_image_7: $input_image_7
            input_image_8: $input_image_8
            input_image_9: $input_image_9
            input_image_10: $input_image_10
            input_image_11: $input_image_11
            input_image_12: $input_image_12
            input_image_13: $input_image_13
            input_image_14: $input_image_14
            optimizePrompt: $optimizePrompt
            aspectRatio: $aspectRatio
            image_size: $image_size
        ) {
            result
            resultData
        }
    }
`;

const MEDIA_PROMPT_ASSISTANT = gql`
    query MediaPromptAssistant(
        $prompt: String
        $mediaType: String
        $outputType: String
        $model: String
        $modelDisplayName: String
        $references: [String]
        $referenceRoles: [String]
        $referenceDescriptions: [String]
        $hasInputImages: Boolean
        $referenceCount: Int
        $selectedInputMode: String
        $settingsSummary: [String]
        $workflowContext: [String]
        $suggestionSeed: Int
    ) {
        media_prompt_assistant(
            prompt: $prompt
            mediaType: $mediaType
            outputType: $outputType
            model: $model
            modelDisplayName: $modelDisplayName
            references: $references
            referenceRoles: $referenceRoles
            referenceDescriptions: $referenceDescriptions
            hasInputImages: $hasInputImages
            referenceCount: $referenceCount
            selectedInputMode: $selectedInputMode
            settingsSummary: $settingsSummary
            workflowContext: $workflowContext
            suggestionSeed: $suggestionSeed
        ) {
            result
        }
    }
`;

const IMAGE_GEMINI_3 = gql`
    query ImageGemini3(
        $text: String!
        $async: Boolean
        $input_image: String
        $input_image_2: String
        $input_image_3: String
        $input_image_4: String
        $input_image_5: String
        $input_image_6: String
        $input_image_7: String
        $input_image_8: String
        $input_image_9: String
        $input_image_10: String
        $input_image_11: String
        $input_image_12: String
        $input_image_13: String
        $input_image_14: String
        $optimizePrompt: Boolean
        $aspectRatio: String
        $image_size: String
    ) {
        image_gemini_3(
            text: $text
            async: $async
            input_image: $input_image
            input_image_2: $input_image_2
            input_image_3: $input_image_3
            input_image_4: $input_image_4
            input_image_5: $input_image_5
            input_image_6: $input_image_6
            input_image_7: $input_image_7
            input_image_8: $input_image_8
            input_image_9: $input_image_9
            input_image_10: $input_image_10
            input_image_11: $input_image_11
            input_image_12: $input_image_12
            input_image_13: $input_image_13
            input_image_14: $input_image_14
            optimizePrompt: $optimizePrompt
            aspectRatio: $aspectRatio
            image_size: $image_size
        ) {
            result
            resultData
        }
    }
`;

const IMAGE_QWEN = gql`
    query ImageQwen(
        $text: String!
        $model: String!
        $async: Boolean
        $negativePrompt: String
        $width: Int
        $height: Int
        $aspectRatio: String
        $numberResults: Int
        $output_format: String
        $output_quality: Int
        $input_image: String
        $input_image_2: String
        $input_image_3: String
        $go_fast: Boolean
        $guidance: Float
        $strength: Float
        $image_size: String
        $lora_scale: Float
        $enhance_prompt: Boolean
        $num_inference_steps: Int
        $disable_safety_checker: Boolean
    ) {
        image_qwen(
            text: $text
            model: $model
            async: $async
            negativePrompt: $negativePrompt
            width: $width
            height: $height
            aspectRatio: $aspectRatio
            numberResults: $numberResults
            output_format: $output_format
            output_quality: $output_quality
            input_image: $input_image
            input_image_2: $input_image_2
            input_image_3: $input_image_3
            go_fast: $go_fast
            guidance: $guidance
            strength: $strength
            image_size: $image_size
            lora_scale: $lora_scale
            enhance_prompt: $enhance_prompt
            num_inference_steps: $num_inference_steps
            disable_safety_checker: $disable_safety_checker
        ) {
            result
        }
    }
`;

const IMAGE_SEEDREAM4 = gql`
    query ImageSeedream4(
        $text: String!
        $model: String!
        $async: Boolean
        $size: String
        $width: Int
        $height: Int
        $aspectRatio: String
        $maxImages: Int
        $numberResults: Int
        $input_image: String
        $input_image_1: String
        $input_image_2: String
        $input_image_3: String
        $sequentialImageGeneration: String
        $seed: Int
    ) {
        image_seedream4(
            text: $text
            model: $model
            async: $async
            size: $size
            width: $width
            height: $height
            aspectRatio: $aspectRatio
            maxImages: $maxImages
            numberResults: $numberResults
            input_image: $input_image
            input_image_1: $input_image_1
            input_image_2: $input_image_2
            input_image_3: $input_image_3
            sequentialImageGeneration: $sequentialImageGeneration
            seed: $seed
        ) {
            result
        }
    }
`;

const VIDEO_VEO = gql`
    query VideoVeo(
        $text: String!
        $async: Boolean
        $image: String
        $video: String
        $lastFrame: String
        $model: String
        $aspectRatio: String
        $durationSeconds: Int
        $enhancePrompt: Boolean
        $generateAudio: Boolean
        $negativePrompt: String
        $personGeneration: String
        $sampleCount: Int
        $storageUri: String
        $location: String
        $seed: Int
    ) {
        video_veo(
            text: $text
            async: $async
            image: $image
            video: $video
            lastFrame: $lastFrame
            model: $model
            aspectRatio: $aspectRatio
            durationSeconds: $durationSeconds
            enhancePrompt: $enhancePrompt
            generateAudio: $generateAudio
            negativePrompt: $negativePrompt
            personGeneration: $personGeneration
            sampleCount: $sampleCount
            storageUri: $storageUri
            location: $location
            seed: $seed
        ) {
            result
        }
    }
`;

const VIDEO_SEEDANCE = gql`
    query VideoSeedance(
        $text: String!
        $async: Boolean
        $model: String
        $resolution: String
        $aspectRatio: String
        $duration: Int
        $image: String
        $seed: Int
        $camera_fixed: Boolean
        $generate_audio: Boolean
    ) {
        video_seedance(
            text: $text
            async: $async
            model: $model
            resolution: $resolution
            aspectRatio: $aspectRatio
            duration: $duration
            image: $image
            seed: $seed
            camera_fixed: $camera_fixed
            generate_audio: $generate_audio
        ) {
            result
        }
    }
`;

const MEDIA_GENERATE = gql`
    query MediaGenerate(
        $model: String!
        $text: String!
        $async: Boolean
        $inputImages: [String]
        $inputImageRoles: [String]
        $inputVideos: [String]
        $aspectRatio: String
        $duration: Int
        $outputFormat: String
        $outputQuality: Int
        $quality: String
        $negativePrompt: String
        $numberResults: Int
        $seed: Int
        $optimizePrompt: Boolean
        $generateAudio: Boolean
        $forceInstrumental: Boolean
        $processingType: String
        $scene: String
        $targetResolution: String
        $targetFps: Int
        $enhanceModel: String
        $upscaleFactor: String
        $subjectDetection: String
        $faceEnhancement: Boolean
        $faceEnhancementCreativity: Int
        $faceEnhancementStrength: Float
        $cutFirstSecond: Boolean
        $noOp: Boolean
        $resolution: String
        $cameraFixed: Boolean
        $enhancePrompt: Boolean
        $imageSize: String
        $width: Int
        $height: Int
        $size: String
        $lyrics: String
        $isInstrumental: Boolean
        $lyricsOptimizer: Boolean
        $audioUrl: String
        $inputAudioUrl: String
        $inputAudio: [String]
        $fps: Int
        $generationMode: String
        $watermark: Boolean
        $matchInputImage: Boolean
        $enablePromptExpansion: Boolean
        $layerDecomposition: Boolean
        $styleId: String
        $styleMatch: String
        $sourceUrl: String
        $sourceLanguage: String
        $targetLanguage: String
        $cloningStrength: Int
        $background: String
        $outputCompression: Int
        $promptUpsampler: String
        $draft: Boolean
        $autoAspectRatio: Boolean
        $webGrounding: Boolean
        $complexity: String
        $frameCount: Int
        $frameDurationMs: Int
        $svgModel: String
        $contextWindow: String
        $keyframePositions: String
        $multiPrompt: String
        $videoReferenceType: String
        $keepOriginalSound: Boolean
        $characterOrientation: String
        $textNormalization: Boolean
        $creativity: Int
        $grain: Boolean
        $grainModel: String
        $grainSize: Int
        $grainDensity: Int
        $grainStrength: Int
        $saturation: Float
        $audioFormat: String
        $sampleRate: Int
        $bitrate: Int
        $voiceName: String
        $speaker1Name: String
        $speaker1VoiceName: String
        $speaker2Name: String
        $speaker2VoiceName: String
        $mode: String
        $language: String
        $speaker: String
        $referenceText: String
        $styleInstruction: String
        $voiceDescription: String
        $voice: String
        $voiceScript: String
        $voiceLanguage: String
        $voicePrompt: String
        $videoPrompt: String
        $strengthNegativePrompt: Float
        $disableSafetyFilter: Boolean
        $disablePromptUpsampling: Boolean
        $stability: Float
        $similarityBoost: Float
        $style: Float
        $speed: Float
        $previousText: String
        $nextText: String
        $languageCode: String
        $voiceId: String
        $customVoiceId: String
        $volume: Float
        $pitch: Int
        $emotion: String
        $channel: String
        $languageBoost: String
        $subtitleEnable: Boolean
        $englishNormalization: Boolean
        $contextId: String
    ) {
        media_generate(
            model: $model
            text: $text
            async: $async
            inputImages: $inputImages
            inputImageRoles: $inputImageRoles
            inputVideos: $inputVideos
            aspectRatio: $aspectRatio
            duration: $duration
            outputFormat: $outputFormat
            outputQuality: $outputQuality
            quality: $quality
            negativePrompt: $negativePrompt
            numberResults: $numberResults
            seed: $seed
            optimizePrompt: $optimizePrompt
            generateAudio: $generateAudio
            forceInstrumental: $forceInstrumental
            processingType: $processingType
            scene: $scene
            targetResolution: $targetResolution
            targetFps: $targetFps
            enhanceModel: $enhanceModel
            upscaleFactor: $upscaleFactor
            subjectDetection: $subjectDetection
            faceEnhancement: $faceEnhancement
            faceEnhancementCreativity: $faceEnhancementCreativity
            faceEnhancementStrength: $faceEnhancementStrength
            cutFirstSecond: $cutFirstSecond
            noOp: $noOp
            resolution: $resolution
            cameraFixed: $cameraFixed
            enhancePrompt: $enhancePrompt
            imageSize: $imageSize
            width: $width
            height: $height
            size: $size
            lyrics: $lyrics
            isInstrumental: $isInstrumental
            lyricsOptimizer: $lyricsOptimizer
            audioUrl: $audioUrl
            inputAudioUrl: $inputAudioUrl
            inputAudio: $inputAudio
            fps: $fps
            generationMode: $generationMode
            watermark: $watermark
            matchInputImage: $matchInputImage
            enablePromptExpansion: $enablePromptExpansion
            layerDecomposition: $layerDecomposition
            styleId: $styleId
            styleMatch: $styleMatch
            sourceUrl: $sourceUrl
            sourceLanguage: $sourceLanguage
            targetLanguage: $targetLanguage
            cloningStrength: $cloningStrength
            background: $background
            outputCompression: $outputCompression
            promptUpsampler: $promptUpsampler
            draft: $draft
            autoAspectRatio: $autoAspectRatio
            webGrounding: $webGrounding
            complexity: $complexity
            frameCount: $frameCount
            frameDurationMs: $frameDurationMs
            svgModel: $svgModel
            contextWindow: $contextWindow
            keyframePositions: $keyframePositions
            multiPrompt: $multiPrompt
            videoReferenceType: $videoReferenceType
            keepOriginalSound: $keepOriginalSound
            characterOrientation: $characterOrientation
            textNormalization: $textNormalization
            creativity: $creativity
            grain: $grain
            grainModel: $grainModel
            grainSize: $grainSize
            grainDensity: $grainDensity
            grainStrength: $grainStrength
            saturation: $saturation
            audioFormat: $audioFormat
            sampleRate: $sampleRate
            bitrate: $bitrate
            voiceName: $voiceName
            speaker1Name: $speaker1Name
            speaker1VoiceName: $speaker1VoiceName
            speaker2Name: $speaker2Name
            speaker2VoiceName: $speaker2VoiceName
            mode: $mode
            language: $language
            speaker: $speaker
            referenceText: $referenceText
            styleInstruction: $styleInstruction
            voiceDescription: $voiceDescription
            voice: $voice
            voiceScript: $voiceScript
            voiceLanguage: $voiceLanguage
            voicePrompt: $voicePrompt
            videoPrompt: $videoPrompt
            strengthNegativePrompt: $strengthNegativePrompt
            disableSafetyFilter: $disableSafetyFilter
            disablePromptUpsampling: $disablePromptUpsampling
            stability: $stability
            similarityBoost: $similarityBoost
            style: $style
            speed: $speed
            previousText: $previousText
            nextText: $nextText
            languageCode: $languageCode
            voiceId: $voiceId
            customVoiceId: $customVoiceId
            volume: $volume
            pitch: $pitch
            emotion: $emotion
            channel: $channel
            languageBoost: $languageBoost
            subtitleEnable: $subtitleEnable
            englishNormalization: $englishNormalization
            contextId: $contextId
        ) {
            result
            resultData
        }
    }
`;

const MEDIA_PROMPT_TAGS = gql`
    query MediaPromptTags($text: String!) {
        media_prompt_tags(text: $text) {
            result
        }
    }
`;

const JIRA_STORY = gql`
    query JiraStory(
        $text: String!
        $storyType: String
        $storyCount: String
        $async: Boolean
    ) {
        jira_story(
            text: $text
            storyType: $storyType
            storyCount: $storyCount
            async: $async
        ) {
            result
        }
    }
`;

const getWorkspacePromptQuery = getRunWorkspacePromptQuery;

// Agent-specific query with fileAccessPlan and reasoningEffort
const getWorkspaceAgentQuery = (pathwayName) => {
    return gql`
        query ${pathwayName}(
            $chatHistory: [MultiMessage]
            $async: Boolean
            $model: String
            $fileAccessPlan: [FileAccessTargetInput]
            $contextId: String
            $contextKey: String
            $reasoningEffort: String
        ) {
            ${pathwayName}(
                chatHistory: $chatHistory
                async: $async
                model: $model
                fileAccessPlan: $fileAccessPlan
                contextId: $contextId
                contextKey: $contextKey
                reasoningEffort: $reasoningEffort
            ) {
                result
                tool
            }
        }
    `;
};

const AZURE_VIDEO_TRANSLATE = gql`
    query (
        $mode: String
        $sourcelocale: String
        $targetlocale: String
        $sourcevideooraudiofilepath: String
        $stream: Boolean
    ) {
        azure_video_translate(
            mode: $mode
            sourcelocale: $sourcelocale
            targetlocale: $targetlocale
            sourcevideooraudiofilepath: $sourcevideooraudiofilepath
            stream: $stream
        ) {
            result
        }
    }
`;

const SYS_GET_ENTITIES = gql`
    query Sys_get_entities(
        $userId: String
        $fresh: String
        $entityId: String
        $query: String
        $offset: Int
    ) {
        sys_get_entities(
            userId: $userId
            fresh: $fresh
            entityId: $entityId
            query: $query
            offset: $offset
        ) {
            result
        }
    }
`;

const SYS_ENTITY_UPSERT_PERSONAL = gql`
    query Sys_entity_upsert_personal($userId: String!, $name: String) {
        sys_entity_upsert_personal(userId: $userId, name: $name) {
            result
        }
    }
`;

const SYS_TOOL_MERMAID = gql`
    query Sys_tool_mermaid($chatHistory: [MultiMessage], $async: Boolean) {
        sys_tool_mermaid(chatHistory: $chatHistory, async: $async) {
            result
            tool
        }
    }
`;

const WORKSPACE_APPLET_EDIT = gql`
    query WorkspaceAppletEdit(
        $text: String!
        $async: Boolean
        $stream: Boolean
        $promptEndpoint: String
        $fileEndpoint: String
        $dataEndpoint: String
        $currentHtml: String
        $promptDetails: String
    ) {
        workspace_applet_edit(
            text: $text
            promptEndpoint: $promptEndpoint
            dataEndpoint: $dataEndpoint
            fileEndpoint: $fileEndpoint
            currentHtml: $currentHtml
            async: $async
            stream: $stream
            promptDetails: $promptDetails
        ) {
            result
        }
    }
`;

const AI_TEXT_EDIT = gql`
    query AiTextEdit(
        $text: String!
        $currentText: String
        $context: String
        $async: Boolean
        $stream: Boolean
    ) {
        ai_text_edit(
            text: $text
            currentText: $currentText
            context: $context
            async: $async
            stream: $stream
        ) {
            result
        }
    }
`;

const QUERIES = {
    AZURE_VIDEO_TRANSLATE,
    CHAT_TITLE,
    IMAGE,
    IMAGE_FLUX,
    IMAGE_GEMINI_25,
    IMAGE_GEMINI_31,
    MEDIA_PROMPT_ASSISTANT,
    IMAGE_GEMINI_3,
    VIDEO_VEO,
    VIDEO_SEEDANCE,
    MEDIA_PROMPT_TAGS,
    SYS_READ_MEMORY,
    SYS_SAVE_MEMORY,
    SOURCE_QA,
    SOURCE_QA_INITIAL_QUESTIONS,
    SYS_ENTITY_AGENT,
    SYS_ENTITY_UPDATE,
    SYS_GET_ENTITIES,
    SYS_ENTITY_UPSERT_PERSONAL,
    SYS_TOOL_MERMAID,
    EXPAND_STORY,
    FORMAT_PARAGRAPH_TURBO,
    SELECT_SERVICES,
    SELECT_EXTENSION,
    SUMMARY,
    HASHTAGS,
    HEADLINE,
    GRAMMAR,
    GRAMMAR_AR,
    SPELLING,
    PARAPHRASE,
    TOPICS,
    KEYWORDS,
    TAGS,
    JIRA_STORY,
    getWorkspacePromptQuery,
    getWorkspaceAgentQuery,
    STYLE_GUIDE,
    ENTITIES,
    STORY_ANGLES,
    SUMMARIZE_TURBO,
    TRANSCRIBE,
    TRANSCRIBE_NEURALSPACE,
    TRANSCRIBE_GEMINI,
    TRANSCRIBE_MAI_15,
    TRANSCRIBE_MAI_2,
    TRANSCRIBE_GEMINI_35,
    TRANSCRIBE_SCRIBE_V2,
    TRANSCRIBE_XAI_GEMINI,
    TRANSCRIBE_XAI,
    TRANSLATE,
    TRANSLATE_AZURE,
    TRANSLATE_GOOGLE_LLM,
    TRANSLATE_CONTEXT,
    TIMELINE,
    TRANSLATE_SUBTITLE,
    HIGHLIGHTS,
    REMOVE_CONTENT,
    HEADLINE_CUSTOM,
    SUBHEAD,
    VISION,
    WORKSPACE_APPLET_EDIT,
    AI_TEXT_EDIT,
};

const SUBSCRIPTIONS = {
    REQUEST_PROGRESS,
};

const PUT_PATHWAY = gql`
    mutation PutPathway(
        $name: String!
        $pathway: PathwayInput!
        $userId: String!
        $secret: String!
        $displayName: String
        $key: String!
    ) {
        putPathway(
            name: $name
            pathway: $pathway
            userId: $userId
            secret: $secret
            displayName: $displayName
            key: $key
        ) {
            name
        }
    }
`;

const DELETE_PATHWAY = gql`
    mutation DeletePathway(
        $name: String!
        $userId: String!
        $secret: String!
        $key: String!
    ) {
        deletePathway(name: $name, userId: $userId, secret: $secret, key: $key)
    }
`;

const SYS_MODEL_METADATA = gql`
    query SysModelMetadata($category: String) {
        sys_model_metadata(category: $category) {
            result
        }
    }
`;

const MUTATIONS = {
    CANCEL_REQUEST,
    CLIENT_TOOL_HEARTBEAT,
    INJECT_AGENT_MESSAGE,
    SUBMIT_CLIENT_TOOL_RESULT,
    PUT_PATHWAY,
    DELETE_PATHWAY,
};

export {
    getClient,
    SYS_MODEL_METADATA,
    AZURE_VIDEO_TRANSLATE,
    EXPAND_STORY,
    SYS_READ_MEMORY,
    SYS_SAVE_MEMORY,
    SOURCE_QA,
    SOURCE_QA_INITIAL_QUESTIONS,
    SYS_ENTITY_AGENT,
    SYS_ENTITY_UPDATE,
    SYS_GET_ENTITIES,
    SYS_ENTITY_UPSERT_PERSONAL,
    SYS_TOOL_MERMAID,
    SELECT_SERVICES,
    SUMMARY,
    HASHTAGS,
    HEADLINE,
    IMAGE_FLUX,
    IMAGE_GEMINI_25,
    IMAGE_GEMINI_31,
    MEDIA_PROMPT_ASSISTANT,
    IMAGE_GEMINI_3,
    IMAGE_QWEN,
    IMAGE_SEEDREAM4,
    VIDEO_VEO,
    VIDEO_SEEDANCE,
    MEDIA_GENERATE,
    MEDIA_PROMPT_TAGS,
    GRAMMAR,
    SPELLING,
    PARAPHRASE,
    TOPICS,
    KEYWORDS,
    STORY_ANGLES,
    STYLE_GUIDE,
    ENTITIES,
    QUERIES,
    SUBSCRIPTIONS,
    MUTATIONS,
    SUMMARIZE_TURBO,
    TRANSLATE,
    TRANSLATE_AZURE,
    TRANSLATE_GOOGLE_LLM,
    TRANSLATE_CONTEXT,
    TIMELINE,
    TRANSLATE_SUBTITLE,
    HIGHLIGHTS,
    REMOVE_CONTENT,
    JIRA_STORY,
    TRANSCRIBE_MAI_15,
    TRANSCRIBE_MAI_2,
    TRANSCRIBE_GEMINI_35,
    TRANSCRIBE_SCRIBE_V2,
    TRANSCRIBE_XAI_GEMINI,
    TRANSCRIBE_XAI,
    VISION,
    WORKSPACE_APPLET_EDIT,
};
